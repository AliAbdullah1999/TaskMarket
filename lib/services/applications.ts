import type { ApplicationStatus } from "@prisma/client";
import { prisma } from "../db";
import { assertEmailVerified, getCandidateApplicationAllowance, isJobAcceptingApplications } from "../entitlements";
import { fail } from "../errors";
import { notifyApplicationReceived, notifyApplicationStatus, notifyApplicationWithdrawn } from "../notifications";
import { isUniqueViolation, serializable } from "../transactions";
import type { Actor } from "./jobs";
import { evaluateAnswers } from "./screening";

/** Statuses an employer may set, and the statuses from which a change is still allowed. */
export const EMPLOYER_SETTABLE_STATUSES: ApplicationStatus[] = ["REVIEWING", "SHORTLISTED", "HIRED", "REJECTED"];
export const OPEN_APPLICATION_STATUSES: ApplicationStatus[] = ["SUBMITTED", "REVIEWING", "SHORTLISTED"];

/**
 * Closes any interview still proposed or confirmed when its application ends. No separate
 * email is sent: the rejection or withdrawal email already tells the other side.
 */
export async function cancelOpenInterviews(applicationId: string, cancelledBy: "EMPLOYER" | "CANDIDATE", cancelReason: string) {
  await prisma.interview.updateMany({
    where: { applicationId, status: { in: ["PROPOSED", "CONFIRMED"] } },
    data: { status: "CANCELLED", cancelledBy, cancelReason },
  });
}

export async function submitApplication(
  actor: Actor | null,
  input: { jobId: string; coverLetter: string; includeCv?: boolean; answers?: Record<string, string[]>; documentIds?: string[] },
  now = new Date(),
) {
  if (!actor) fail("Please log in to apply.");
  if (actor.userType !== "CANDIDATE") fail("Only candidate accounts can apply for jobs.");
  const coverLetter = input.coverLetter.trim();
  if (coverLetter.length > 3000) fail("Cover letter must be 3,000 characters or fewer.");
  if (!input.jobId) fail("This job could not be found.");

  let application;
  try {
    application = await serializable(async (tx) => {
      await assertEmailVerified(tx, actor.id, "applying for jobs");
      const job = await tx.job.findUnique({
        where: { id: input.jobId },
        select: { id: true, employerId: true, status: true, expiresAt: true, employer: { select: { status: true } } },
      });
      if (!job) fail("This job could not be found.");
      // Listings of suspended employers are hidden, so they cannot be applied to either.
      if (!isJobAcceptingApplications(job, now) || job.employer.status !== "ACTIVE") fail("This job is no longer accepting applications.");

      const duplicate = await tx.jobApplication.findUnique({
        where: { jobId_candidateId: { jobId: job.id, candidateId: actor.id } },
        select: { id: true },
      });
      if (duplicate) fail("You have already applied for this job.");

      const allowance = await getCandidateApplicationAllowance(tx, actor.id, now);
      if (!allowance.canApply) {
        fail("You have used all 3 free applications for this month. Upgrade to Candidate Pro to keep applying.");
      }

      // The CV is shared only when the candidate asked for it and actually has one.
      const cvShared = Boolean(input.includeCv) && Boolean(await tx.candidateCv.findUnique({ where: { userId: actor.id }, select: { id: true } }));

      // Extra documents are attached only if they are the candidate's own; anything else is dropped.
      const requested = [...new Set(input.documentIds ?? [])].filter(Boolean);
      const documents = requested.length
        ? await tx.candidateDocument.findMany({ where: { userId: actor.id, id: { in: requested } }, select: { id: true } })
        : [];

      // Read inside the transaction: the questions cannot change once this application exists.
      const questions = await tx.jobQuestion.findMany({ where: { jobId: job.id }, orderBy: { position: "asc" } });
      const screening = evaluateAnswers(questions, input.answers ?? {});
      const autoRejected = screening.result === "AUTO_REJECTED";

      return tx.jobApplication.create({
        data: {
          jobId: job.id,
          candidateId: actor.id,
          employerId: job.employerId,
          coverLetter: coverLetter || null,
          cvShared,
          status: autoRejected ? "REJECTED" : "SUBMITTED",
          screeningResult: screening.result,
          autoRejectedAt: autoRejected ? now : null,
          answers: { create: screening.answers },
          documents: { create: documents.map((document) => ({ documentId: document.id })) },
        },
        select: { id: true, jobId: true, autoRejectedAt: true },
      });
    }, "Your application could not be submitted because your application count changed. Please try again.");
  } catch (error) {
    if (isUniqueViolation(error)) fail("You have already applied for this job.");
    throw error;
  }
  // A screened-out application is not announced to the employer, and the candidate is
  // emailed later by the daily run (sendAutoRejectionEmails), never at once.
  if (!application.autoRejectedAt) await notifyApplicationReceived(application.id);
  return { id: application.id, jobId: application.jobId };
}

/**
 * Lets a candidate withdraw an application that is still open. Withdrawing is final:
 * the one-application-per-job rule still holds and the application still counts toward
 * the monthly limit, so the limit cannot be reset by withdrawing. From this moment the
 * employer can no longer download the CV or documents that were shared with it.
 */
export async function withdrawApplication(actor: Actor | null, input: { applicationId: string }) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE") fail("Only candidates can withdraw an application.");
  const application = await prisma.jobApplication.findFirst({
    where: { id: input.applicationId, candidateId: actor.id },
    select: { id: true, jobId: true },
  });
  if (!application) fail("Application not found.");
  const updated = await prisma.jobApplication.updateMany({
    where: { id: application.id, candidateId: actor.id, status: { in: OPEN_APPLICATION_STATUSES } },
    data: { status: "WITHDRAWN" },
  });
  if (!updated.count) fail("This application already has a final decision and can no longer be withdrawn.");
  await cancelOpenInterviews(application.id, "CANDIDATE", "The candidate withdrew the application.");
  await notifyApplicationWithdrawn(application.id);
  return { jobId: application.jobId };
}

/**
 * What a candidate can carry over from earlier applications into a new one: their most
 * recent cover letter, and their latest answer to any earlier question with the same
 * wording and type (for choice questions, only choices the new question also offers).
 */
export async function getReusableApplicationContent(
  candidateId: string,
  questions: { id: string; type: string; prompt: string; options: string[] }[],
) {
  const [lastLetter, earlier] = await Promise.all([
    prisma.jobApplication.findFirst({
      where: { candidateId, coverLetter: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { coverLetter: true },
    }),
    questions.length
      ? prisma.applicationAnswer.findMany({
          where: { application: { candidateId }, question: { prompt: { in: questions.map((question) => question.prompt) } } },
          orderBy: { application: { createdAt: "desc" } },
          select: { text: true, choices: true, question: { select: { type: true, prompt: true } } },
          take: 200,
        })
      : [],
  ]);
  const answers: Record<string, string[]> = {};
  for (const question of questions) {
    const match = earlier.find((answer) => answer.question.prompt === question.prompt && answer.question.type === question.type);
    if (!match) continue;
    if (match.text !== null) answers[question.id] = [match.text];
    else {
      const allowed = question.type === "YES_NO" ? match.choices : match.choices.filter((choice) => question.options.includes(choice));
      if (allowed.length) answers[question.id] = allowed;
    }
  }
  return { coverLetter: lastLetter?.coverLetter ?? "", answers };
}

/**
 * Puts an application that a knockout question rejected back under review. This is the
 * only way out of REJECTED, and it exists because the questions are frozen: without it
 * a wrongly configured knockout could not be corrected for the people it turned away.
 */
export async function reconsiderApplicationForEmployer(actor: Actor | null, input: { applicationId: string }) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "EMPLOYER") fail("Only employers can review applications.");
  const updated = await prisma.jobApplication.updateMany({
    where: { id: input.applicationId, employerId: actor.id, status: "REJECTED", autoRejectedAt: { not: null } },
    // Clearing autoRejectedAt makes it an ordinary application again: it counts toward the
    // candidate's monthly limit and the daily run no longer emails a rejection for it.
    data: { status: "REVIEWING", screeningResult: "FLAGGED", autoRejectedAt: null },
  });
  if (!updated.count) fail("Application not found, or it was not rejected by a screening question.");
  const application = await prisma.jobApplication.findUniqueOrThrow({
    where: { id: input.applicationId },
    select: { jobId: true, autoRejectionEmailSentAt: true },
  });
  // Only correct the record with the candidate if they were already told "not selected".
  if (application.autoRejectionEmailSentAt) await notifyApplicationStatus(input.applicationId);
  return { jobId: application.jobId };
}

/**
 * Daily run: tells candidates whose application was rejected by a knockout question.
 * Deliberately not sent at the moment of applying, so the answer that caused the
 * rejection is harder to work out.
 */
export async function sendAutoRejectionEmails(now = new Date()) {
  const pending = await prisma.jobApplication.findMany({
    where: { status: "REJECTED", autoRejectedAt: { lte: now }, autoRejectionEmailSentAt: null },
    orderBy: { autoRejectedAt: "asc" },
    select: { id: true },
    take: 500,
  });
  let sent = 0;
  for (const application of pending) {
    // Claim it first so two overlapping runs, or a reconsideration, cannot cause a second email.
    const claimed = await prisma.jobApplication.updateMany({
      where: { id: application.id, status: "REJECTED", autoRejectedAt: { not: null }, autoRejectionEmailSentAt: null },
      data: { autoRejectionEmailSentAt: now },
    });
    if (!claimed.count) continue;
    await notifyApplicationStatus(application.id);
    sent += 1;
  }
  return sent;
}

export async function updateApplicationStatusForEmployer(
  actor: Actor | null,
  input: { applicationId: string; status: string },
) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "EMPLOYER") fail("Only employers can review applications.");
  const status = EMPLOYER_SETTABLE_STATUSES.find((value) => value === input.status);
  if (!status) fail("Choose a valid application status.");

  const application = await prisma.jobApplication.findFirst({
    where: { id: input.applicationId, employerId: actor.id, job: { employerId: actor.id } },
    select: { id: true, jobId: true, status: true },
  });
  if (!application) fail("Application not found.");

  const updated = await prisma.jobApplication.updateMany({
    where: { id: application.id, employerId: actor.id, status: { in: OPEN_APPLICATION_STATUSES } },
    data: { status },
  });
  if (!updated.count) fail("This application has already been finalised and can no longer be changed.");
  if (status === "REJECTED") await cancelOpenInterviews(application.id, "EMPLOYER", "The application was closed.");
  if (application.status !== status) await notifyApplicationStatus(application.id);
  return { jobId: application.jobId };
}
