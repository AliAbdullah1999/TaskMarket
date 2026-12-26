import { googleCalendarUrl, interviewModeLabels } from "./calendar";
import { APP_NAME } from "./constants";
import { prisma } from "./db";
import { appUrl, sendEmail } from "./email";
import { applicationStatusMeta, formatDate, planLabels } from "./format";

const verificationNames: Record<string, string> = { IDENTITY: "identity", MOBILE: "mobile number", SKILL: "skill", EXPERIENCE: "experience", EMPLOYER: "business" };

/**
 * Transactional emails about activity on the platform. Each function loads what it
 * needs by id and is called after the change is committed. Failures are logged and
 * swallowed: a notification must never undo or block the action it reports.
 */
async function safely(label: string, send: () => Promise<unknown>) {
  try {
    await send();
  } catch (error) {
    console.error(`[notify] ${label} failed`, error);
  }
}

const EMPLOYER_NAME = { select: { fullName: true, email: true, employerProfile: { select: { companyName: true } } } } as const;

function companyOf(employer: { fullName: string; employerProfile: { companyName: string } | null }) {
  return employer.employerProfile?.companyName ?? employer.fullName;
}

/** Tells the employer that a candidate applied. Contact details stay inside the app. */
export function notifyApplicationReceived(applicationId: string) {
  return safely("application received", async () => {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { job: { select: { id: true, title: true } }, candidate: { select: { fullName: true } }, employer: EMPLOYER_NAME },
    });
    if (!application) return;
    await sendEmail({
      to: application.employer.email,
      subject: `New application for ${application.job.title}`,
      text: `${application.candidate.fullName} applied for "${application.job.title}".\n\nReview the application:\n${appUrl(`/applications?job=${application.job.id}`)}`,
    });
  });
}

/** Tells the candidate that the employer moved their application to a new status. */
export function notifyApplicationStatus(applicationId: string) {
  return safely("application status", async () => {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { status: true, job: { select: { title: true } }, candidate: { select: { fullName: true, email: true } }, employer: EMPLOYER_NAME },
    });
    if (!application) return;
    const label = applicationStatusMeta[application.status]?.label ?? application.status;
    await sendEmail({
      to: application.candidate.email,
      subject: `Update on your application for ${application.job.title}`,
      text: `Hi ${application.candidate.fullName},\n\n${companyOf(application.employer)} updated your application for "${application.job.title}".\n\nNew status: ${label}\n\nTrack all your applications:\n${appUrl("/applications")}`,
    });
  });
}

/** Tells the employer that a candidate withdrew, so they stop considering the application. */
export function notifyApplicationWithdrawn(applicationId: string) {
  return safely("application withdrawn", async () => {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { job: { select: { id: true, title: true } }, candidate: { select: { fullName: true } }, employer: EMPLOYER_NAME },
    });
    if (!application) return;
    await sendEmail({
      to: application.employer.email,
      subject: `Application withdrawn for ${application.job.title}`,
      text: `${application.candidate.fullName} withdrew their application for "${application.job.title}". Their CV and documents can no longer be downloaded.\n\nYour other applicants:\n${appUrl(`/applications?job=${application.job.id}`)}`,
    });
  });
}

export function notifyMembershipReviewed(subscriptionId: string) {
  return safely("membership reviewed", async () => {
    const subscription = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
      select: { id: true, amount: true, plan: true, status: true, currentPeriodStart: true, currentPeriodEnd: true, reviewNote: true, user: { select: { fullName: true, email: true } } },
    });
    if (!subscription || (subscription.status !== "ACTIVE" && subscription.status !== "REJECTED")) return;
    const receipt = subscription.amount !== null ? `\n\nAmount paid: PKR ${subscription.amount.toLocaleString("en-PK")}\nYour receipt:\n${appUrl(`/billing/receipts/${subscription.id}`)}` : "";
    const plan = planLabels[subscription.plan];
    const approved = subscription.status === "ACTIVE";
    await sendEmail({
      to: subscription.user.email,
      subject: approved ? `Your ${plan} membership is active` : `Your ${plan} request was not approved`,
      text: approved
        ? `Hi ${subscription.user.fullName},\n\nYour payment was confirmed and ${plan} is active from ${formatDate(subscription.currentPeriodStart)} to ${formatDate(subscription.currentPeriodEnd)}.${receipt}\n\nBilling history:\n${appUrl("/billing")}`
        : `Hi ${subscription.user.fullName},\n\nWe could not approve your ${plan} request.${subscription.reviewNote ? `\n\nReason: ${subscription.reviewNote}` : ""}\n\nYou can submit a new request at any time:\n${appUrl("/pricing")}`,
    });
  });
}

export function notifyRenewalDue(subscriptionId: string) {
  return safely("renewal reminder", async () => {
    const subscription = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
      select: { plan: true, currentPeriodEnd: true, user: { select: { fullName: true, email: true } } },
    });
    if (!subscription) return;
    const plan = planLabels[subscription.plan];
    await sendEmail({
      to: subscription.user.email,
      subject: `Your ${plan} membership ends on ${formatDate(subscription.currentPeriodEnd)}`,
      text: `Hi ${subscription.user.fullName},\n\nYour ${plan} membership ends on ${formatDate(subscription.currentPeriodEnd)}. To keep your benefits without a gap, request a renewal now; the new period starts when the current one ends.\n\n${appUrl("/pricing")}`,
    });
  });
}

export function notifyJobRemoved(jobId: string) {
  return safely("job removed", async () => {
    const job = await prisma.job.findUnique({ where: { id: jobId }, select: { title: true, removedReason: true, employer: EMPLOYER_NAME } });
    if (!job) return;
    await sendEmail({
      to: job.employer.email,
      subject: `Your listing "${job.title}" was removed`,
      text: `Hi ${job.employer.fullName},\n\nOur team removed your job listing "${job.title}" from ${APP_NAME}.\n\nReason: ${job.removedReason ?? "It did not meet our listing rules."}\n\nIf you believe this was a mistake, reply to this email or contact support. Our listing rules are in the Terms of Service:\n${appUrl("/terms")}`,
    });
  });
}

/** One email listing the new jobs that match a candidate's saved alerts. Sent only to members who asked for it. */
export function notifyJobAlertDigest(input: {
  to: string;
  fullName: string;
  jobs: { id: string; title: string; city: string; company: string }[];
  unsubscribeToken: string;
}) {
  return safely("job alert", async () => {
    const count = input.jobs.length;
    const lines = input.jobs.map((job) => `${job.title} — ${job.company}, ${job.city}\n${appUrl(`/jobs/${job.id}`)}`);
    const stopUrl = appUrl(`/alerts/unsubscribe?token=${encodeURIComponent(input.unsubscribeToken)}`);
    await sendEmail({
      to: input.to,
      subject: count === 1 ? `New job for you: ${input.jobs[0].title}` : `${count} new jobs match your alerts`,
      text: `Hi ${input.fullName},\n\nNew on ${APP_NAME} since your last alert:\n\n${lines.join("\n\n")}\n\nChange or remove your alerts:\n${appUrl("/alerts")}\n\nStop all job alert emails:\n${stopUrl}`,
    });
  });
}

/** Tells a candidate that an employer invited them to apply. The employer never sees the candidate's address. */
export function notifyInvitation(invitationId: string) {
  return safely("invitation", async () => {
    const invitation = await prisma.jobInvitation.findUnique({
      where: { id: invitationId },
      select: { message: true, job: { select: { id: true, title: true, city: true } }, candidate: { select: { fullName: true, email: true } }, employer: EMPLOYER_NAME },
    });
    if (!invitation) return;
    const company = companyOf(invitation.employer);
    await sendEmail({
      to: invitation.candidate.email,
      subject: `${company} invited you to apply: ${invitation.job.title}`,
      text: `Hi ${invitation.candidate.fullName},\n\n${company} found your profile on ${APP_NAME} and invited you to apply for "${invitation.job.title}" (${invitation.job.city}).${invitation.message ? `\n\nTheir message:\n${invitation.message}` : ""}\n\nView the job and apply:\n${appUrl(`/jobs/${invitation.job.id}`)}\n\nYou received this because your profile is visible in employer search. You can turn that off from your profile at any time.`,
    });
  });
}

/**
 * Tells the other participant that a message is waiting. The message itself is not put
 * in the email: it stays inside the app, where only the two participants can read it.
 */
export function notifyNewMessage(applicationId: string, senderRole: "EMPLOYER" | "CANDIDATE") {
  return safely("new message", async () => {
    const application = await prisma.jobApplication.findUnique({
      where: { id: applicationId },
      select: { job: { select: { title: true } }, candidate: { select: { fullName: true, email: true } }, employer: EMPLOYER_NAME },
    });
    if (!application) return;
    const fromEmployer = senderRole === "EMPLOYER";
    const sender = fromEmployer ? companyOf(application.employer) : application.candidate.fullName;
    const recipient = fromEmployer ? application.candidate : application.employer;
    await sendEmail({
      to: recipient.email,
      subject: `New message from ${sender} about ${application.job.title}`,
      text: `Hi ${recipient.fullName},\n\n${sender} sent you a message about "${application.job.title}" on ${APP_NAME}.\n\nRead and reply:\n${appUrl(`/applications/${applicationId}`)}`,
    });
  });
}

export type InterviewEvent = "proposed" | "new-times" | "confirmed" | "cancelled" | "reminder";

/** Emails about an interview: to whoever has to act next, or to both sides once it is confirmed. */
export function notifyInterview(interviewId: string, event: InterviewEvent) {
  return safely(`interview ${event}`, async () => {
    const interview = await prisma.interview.findUnique({
      where: { id: interviewId },
      select: {
        id: true,
        awaiting: true,
        mode: true,
        durationMinutes: true,
        location: true,
        note: true,
        scheduledAt: true,
        cancelledBy: true,
        cancelReason: true,
        slots: { orderBy: { startsAt: "asc" }, select: { startsAt: true } },
        application: {
          select: { id: true, job: { select: { title: true } }, candidate: { select: { fullName: true, email: true } }, employer: EMPLOYER_NAME },
        },
      },
    });
    if (!interview) return;
    const { application } = interview;
    const company = companyOf(application.employer);
    const title = application.job.title;
    const link = appUrl(`/applications/${application.id}`);
    const when = (date: Date) => `${formatDate(date, true)} (Pakistan time)`;
    const details = `${interviewModeLabels[interview.mode]}, ${interview.durationMinutes} minutes${interview.location ? `\nWhere: ${interview.location}` : ""}`;
    const candidate = { ...application.candidate, counterpart: company };
    const employer = { fullName: application.employer.fullName, email: application.employer.email, counterpart: application.candidate.fullName };
    const send = (to: typeof candidate, subject: string, body: string) =>
      sendEmail({ to: to.email, subject, text: `Hi ${to.fullName},\n\n${body}\n\n${link}` });

    if (event === "proposed") {
      const times = interview.slots.map((slot) => `- ${when(slot.startsAt)}`).join("\n");
      await send(
        candidate,
        `Interview invitation from ${company}: ${title}`,
        `${company} would like to interview you for "${title}".\n\n${details}\n\nProposed times:\n${times}${interview.note ? `\n\nTheir note:\n${interview.note}` : ""}\n\nAccept a time, suggest other times, or decline:`,
      );
    } else if (event === "new-times") {
      const to = interview.awaiting === "EMPLOYER" ? employer : candidate;
      const times = interview.slots.map((slot) => `- ${when(slot.startsAt)}`).join("\n");
      await send(to, `New interview times suggested: ${title}`, `${to.counterpart} suggested other times for the "${title}" interview:\n${times}\n\nAccept one, suggest others, or cancel:`);
    } else if (event === "confirmed" && interview.scheduledAt) {
      const calendar = googleCalendarUrl({
        title: `Interview: ${title} (${company})`,
        description: `${interviewModeLabels[interview.mode]} for "${title}" between ${application.candidate.fullName} and ${company}, arranged on ${APP_NAME}.`,
        location: interview.location ?? "",
        start: interview.scheduledAt,
        end: new Date(interview.scheduledAt.getTime() + interview.durationMinutes * 60_000),
      });
      for (const to of [candidate, employer]) {
        await send(
          to,
          `Interview confirmed: ${title}, ${formatDate(interview.scheduledAt, true)}`,
          `Your interview with ${to.counterpart} for "${title}" is confirmed.\n\nWhen: ${when(interview.scheduledAt)}\n${details}\n\nAdd to Google Calendar:\n${calendar}\n\nDownload a calendar file (Outlook, Apple):\n${appUrl(`/interviews/${interview.id}/calendar`)}\n\nView or cancel:`,
        );
      }
    } else if (event === "reminder" && interview.scheduledAt) {
      for (const to of [candidate, employer]) {
        await send(
          to,
          `Reminder: interview for ${title}, ${formatDate(interview.scheduledAt, true)}`,
          `Your interview with ${to.counterpart} for "${title}" is coming up.\n\nWhen: ${when(interview.scheduledAt)}\n${details}\n\nIf you can no longer make it, cancel here so the other side knows:`,
        );
      }
    } else if (event === "cancelled") {
      const to = interview.cancelledBy === "EMPLOYER" ? candidate : employer;
      await send(
        to,
        `Interview cancelled: ${title}`,
        `${to.counterpart} cancelled the "${title}" interview${interview.scheduledAt ? ` that was set for ${when(interview.scheduledAt)}` : ""}.${interview.cancelReason ? `\n\nReason: ${interview.cancelReason}` : ""}\n\nThe application itself is unchanged:`,
      );
    }
  });
}

/** Tells a member the outcome of a verification they asked for. The reason is included when it was not approved. */
export function notifyVerificationReviewed(requestId: string) {
  return safely("verification reviewed", async () => {
    const request = await prisma.verificationRequest.findUnique({
      where: { id: requestId },
      select: { kind: true, status: true, reviewNote: true, user: { select: { fullName: true, email: true } } },
    });
    if (!request || request.status === "PENDING" || request.status === "UNDER_REVIEW") return;
    const name = verificationNames[request.kind] ?? "account";
    const approved = request.status === "VERIFIED";
    await sendEmail({
      to: request.user.email,
      subject: approved ? `Your ${name} verification was approved` : `Your ${name} verification was not approved`,
      text: approved
        ? `Hi ${request.user.fullName},\n\nOur team completed the ${name} check you asked for and approved it. It is now shown on your ${APP_NAME} profile.\n\n${appUrl("/verification")}`
        : `Hi ${request.user.fullName},\n\nOur team reviewed the ${name} check you asked for and could not approve it.\n\nReason: ${request.reviewNote ?? "not given"}\n\nYou can send a new request at any time:\n${appUrl("/verification")}`,
    });
  });
}

/**
 * One email about the workers that newly match an employer's saved search. It carries
 * what the search shows (reference, headline, city), never a name or a contact detail.
 */
export function notifySavedSearchMatches(input: {
  employerId: string;
  searchName: string;
  query: string;
  total: number;
  workers: { ref: string; profileId: string; headline: string; city: string | null; reason: string }[];
  unsubscribeToken: string;
}) {
  return safely("saved search", async () => {
    const employer = await prisma.user.findUnique({ where: { id: input.employerId }, select: { fullName: true, email: true } });
    if (!employer) return;
    const lines = input.workers.map((worker) => `${worker.reason}: ${worker.headline}${worker.city ? `, ${worker.city}` : ""} (Worker ${worker.ref})\n${appUrl(`/candidates/${worker.profileId}`)}`);
    const more = input.total > input.workers.length ? `\n\nand ${input.total - input.workers.length} more.` : "";
    await sendEmail({
      to: employer.email,
      subject: input.total === 1 ? `1 worker matches "${input.searchName}"` : `${input.total} workers match "${input.searchName}"`,
      text: `Hi ${employer.fullName},\n\nNews for your saved search "${input.searchName}" on ${APP_NAME}:\n\n${lines.join("\n\n")}${more}\n\nRun the search again:\n${appUrl(`/candidates?${input.query}`)}\n\nChange how often you hear about this search:\n${appUrl("/saved-searches")}\n\nStop emails for this search:\n${appUrl(`/saved-searches/unsubscribe?token=${encodeURIComponent(input.unsubscribeToken)}`)}`,
    });
  });
}
