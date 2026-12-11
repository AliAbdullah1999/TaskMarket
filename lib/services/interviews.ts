import type { InterviewMode, Prisma } from "@prisma/client";
import { type CalendarEvent, interviewModeLabels } from "../calendar";
import { APP_NAME } from "../constants";
import { prisma } from "../db";
import { fail } from "../errors";
import { notifyInterview } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertSingleLine } from "../text";
import { addDays, parsePktDateTime } from "../time";
import { OPEN_APPLICATION_STATUSES } from "./applications";
import type { Actor } from "./jobs";
import { type ThreadRole, getParticipation } from "./messages";

/**
 * Interview scheduling for one application.
 *
 *   PROPOSED --accept a slot--> CONFIRMED --employer, after the time--> COMPLETED
 *       \________________ either side cancels ________________/--> CANCELLED
 *
 * While PROPOSED, `awaiting` names the side that must answer the slots on the table:
 * accept one, answer with other times (which hands the turn back), or cancel. Only the
 * two participants of the application can see or change an interview.
 */
export const INTERVIEW_RULES = {
  maxSlots: 5,
  maxDaysAhead: 90,
  durations: [15, 30, 45, 60, 90, 120],
  locationMax: 300,
  noteMax: 1000,
  reasonMax: 300,
} as const;

export const INTERVIEW_MODES: InterviewMode[] = ["VIDEO", "PHONE", "IN_PERSON"];

const INTERVIEW_SELECT = {
  id: true,
  applicationId: true,
  status: true,
  awaiting: true,
  mode: true,
  durationMinutes: true,
  location: true,
  note: true,
  scheduledAt: true,
  cancelledBy: true,
  cancelReason: true,
  createdAt: true,
  slots: { orderBy: { startsAt: "asc" }, select: { id: true, startsAt: true, proposedBy: true } },
} satisfies Prisma.InterviewSelect;

export type InterviewView = Prisma.InterviewGetPayload<{ select: typeof INTERVIEW_SELECT }>;

/** Reads the proposed times (Pakistan time), dropping empty fields. */
function parseSlots(raw: string[], now: Date) {
  const values = raw.map((value) => value.trim()).filter(Boolean);
  if (!values.length) fail("Propose at least one date and time.");
  if (values.length > INTERVIEW_RULES.maxSlots) fail(`Propose up to ${INTERVIEW_RULES.maxSlots} times.`);
  const latest = addDays(now, INTERVIEW_RULES.maxDaysAhead);
  const times = new Map<number, Date>();
  for (const value of values) {
    const date = parsePktDateTime(value);
    if (!date) fail("One of the proposed times is not a valid date and time.");
    if (date <= now) fail("Proposed times must be in the future.");
    if (date > latest) fail(`Proposed times must be within the next ${INTERVIEW_RULES.maxDaysAhead} days.`);
    times.set(date.getTime(), date);
  }
  return [...times.values()].sort((a, b) => a.getTime() - b.getTime());
}

async function participantInterview(actor: Actor | null, interviewId: string) {
  if (!actor) fail("Please log in to continue.");
  const interview = await prisma.interview.findUnique({ where: { id: interviewId }, select: INTERVIEW_SELECT });
  const participation = interview ? await getParticipation(actor, interview.applicationId) : null;
  if (!interview || !participation) fail("Interview not found.");
  return { interview, ...participation };
}

/** The employer invites an applicant to interview and offers one or more times. */
export async function proposeInterview(
  actor: Actor | null,
  input: { applicationId: string; slots: string[]; mode: string; durationMinutes: number | null; location: string; note: string },
  now = new Date(),
) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "EMPLOYER") fail("Only employers can propose an interview.");
  const mode = INTERVIEW_MODES.find((value) => value === input.mode);
  if (!mode) fail("Choose how the interview will take place.");
  const durationMinutes = INTERVIEW_RULES.durations.find((value) => value === input.durationMinutes);
  if (!durationMinutes) fail("Choose how long the interview will last.");
  const location = input.location.trim();
  const note = input.note.trim();
  if (location.length > INTERVIEW_RULES.locationMax) fail(`The location must be ${INTERVIEW_RULES.locationMax} characters or fewer.`);
  assertSingleLine(location, "Location");
  if (mode === "IN_PERSON" && !location) fail("Enter the address for an in-person interview.");
  if (note.length > INTERVIEW_RULES.noteMax) fail(`The note must be ${INTERVIEW_RULES.noteMax.toLocaleString("en")} characters or fewer.`);
  const slots = parseSlots(input.slots, now);

  const participation = await getParticipation(actor, input.applicationId);
  if (!participation) fail("Application not found.");
  const { application } = participation;
  if (!OPEN_APPLICATION_STATUSES.includes(application.status)) fail("Interviews can only be scheduled while the application is still open.");
  if (application.candidate.status !== "ACTIVE") fail("This candidate's account is no longer active.");
  const active = await prisma.interview.findFirst({
    where: { applicationId: application.id, status: { in: ["PROPOSED", "CONFIRMED"] } },
    select: { id: true },
  });
  if (active) fail("This application already has an interview in progress. Cancel it before proposing another.");
  await enforceRateLimit(rateLimitKey("interview-change", actor.id), RATE_LIMITS.interviewChange, now);

  const interview = await prisma.interview.create({
    data: {
      applicationId: application.id,
      mode,
      durationMinutes,
      location: location || null,
      note: note || null,
      awaiting: "CANDIDATE",
      slots: { create: slots.map((startsAt) => ({ startsAt, proposedBy: "EMPLOYER" as const })) },
    },
    select: { id: true },
  });
  await notifyInterview(interview.id, "proposed");
  return { id: interview.id, applicationId: application.id };
}

/** The side whose turn it is answers with different times, handing the turn back. */
export async function proposeOtherTimes(actor: Actor | null, input: { interviewId: string; slots: string[] }, now = new Date()) {
  const { interview, role } = await participantInterview(actor, input.interviewId);
  if (interview.status !== "PROPOSED") fail("This interview is no longer waiting for a time.");
  if (interview.awaiting !== role) fail("You are waiting for the other side to answer the times already proposed.");
  const slots = parseSlots(input.slots, now);
  await enforceRateLimit(rateLimitKey("interview-change", actor!.id), RATE_LIMITS.interviewChange, now);
  const other: ThreadRole = role === "EMPLOYER" ? "CANDIDATE" : "EMPLOYER";
  await prisma.$transaction(async (tx) => {
    // Guarded on the turn, so two answers sent at once cannot both replace the slots.
    const claimed = await tx.interview.updateMany({ where: { id: interview.id, status: "PROPOSED", awaiting: role }, data: { awaiting: other } });
    if (!claimed.count) fail("This interview changed while you were answering. Reload the page.");
    await tx.interviewSlot.deleteMany({ where: { interviewId: interview.id } });
    await tx.interviewSlot.createMany({ data: slots.map((startsAt) => ({ interviewId: interview.id, startsAt, proposedBy: role })) });
  });
  await notifyInterview(interview.id, "new-times");
  return { applicationId: interview.applicationId };
}

/** The side whose turn it is accepts one of the proposed times. */
export async function acceptInterviewSlot(actor: Actor | null, input: { interviewId: string; slotId: string }, now = new Date()) {
  const { interview, role, application } = await participantInterview(actor, input.interviewId);
  if (interview.status !== "PROPOSED") fail("This interview is no longer waiting for a time.");
  if (interview.awaiting !== role) fail("You are waiting for the other side to choose a time.");
  if (!OPEN_APPLICATION_STATUSES.includes(application.status)) fail("This application is no longer open.");
  const slot = interview.slots.find((item) => item.id === input.slotId);
  if (!slot) fail("Choose one of the proposed times.");
  if (slot.startsAt <= now) fail("That time has already passed. Choose another or propose new times.");
  const confirmed = await prisma.interview.updateMany({
    where: { id: interview.id, status: "PROPOSED", awaiting: role },
    data: { status: "CONFIRMED", scheduledAt: slot.startsAt },
  });
  if (!confirmed.count) fail("This interview changed while you were answering. Reload the page.");
  await notifyInterview(interview.id, "confirmed");
  return { applicationId: interview.applicationId };
}

/** Either side cancels a proposed or confirmed interview. For a candidate, this is how to decline. */
export async function cancelInterview(actor: Actor | null, input: { interviewId: string; reason: string }, now = new Date()) {
  const { interview, role } = await participantInterview(actor, input.interviewId);
  const reason = input.reason.trim();
  if (reason.length > INTERVIEW_RULES.reasonMax) fail(`The reason must be ${INTERVIEW_RULES.reasonMax} characters or fewer.`);
  await enforceRateLimit(rateLimitKey("interview-change", actor!.id), RATE_LIMITS.interviewChange, now);
  const cancelled = await prisma.interview.updateMany({
    where: { id: interview.id, status: { in: ["PROPOSED", "CONFIRMED"] } },
    data: { status: "CANCELLED", cancelledBy: role, cancelReason: reason || null },
  });
  if (!cancelled.count) fail("This interview is already finished or cancelled.");
  await notifyInterview(interview.id, "cancelled");
  return { applicationId: interview.applicationId };
}

/** The employer records that a confirmed interview took place. */
export async function completeInterview(actor: Actor | null, input: { interviewId: string }, now = new Date()) {
  const { interview, role } = await participantInterview(actor, input.interviewId);
  if (role !== "EMPLOYER") fail("Only the employer can mark an interview as completed.");
  const completed = await prisma.interview.updateMany({
    where: { id: interview.id, status: "CONFIRMED", scheduledAt: { lte: now } },
    data: { status: "COMPLETED" },
  });
  if (!completed.count) fail("An interview can be marked completed once it is confirmed and its time has passed.");
  return { applicationId: interview.applicationId };
}

/** An application's interviews, newest first. The caller has already checked participation. */
export function listInterviews(applicationId: string) {
  return prisma.interview.findMany({ where: { applicationId }, orderBy: { createdAt: "desc" }, select: INTERVIEW_SELECT, take: 20 });
}

/** A confirmed interview with what a calendar entry needs, for one of its participants. */
export async function getInterviewForCalendar(actor: Actor | null, interviewId: string): Promise<CalendarEvent | null> {
  if (!actor || !interviewId) return null;
  const interview = await prisma.interview.findUnique({ where: { id: interviewId }, select: INTERVIEW_SELECT });
  if (!interview || interview.status !== "CONFIRMED" || !interview.scheduledAt) return null;
  const participation = await getParticipation(actor, interview.applicationId);
  if (!participation) return null;
  const { application } = participation;
  const company = application.employer.employerProfile?.companyName ?? application.employer.fullName;
  return {
    id: interview.id,
    title: `Interview: ${application.job.title} (${company})`,
    description: `${interviewModeLabels[interview.mode]} for "${application.job.title}" between ${application.candidate.fullName} and ${company}, arranged on ${APP_NAME}.`,
    location: interview.location ?? "",
    start: interview.scheduledAt,
    end: new Date(interview.scheduledAt.getTime() + interview.durationMinutes * 60_000),
  };
}

/** Confirmed interviews starting within this many hours get a reminder from the daily run. */
export const INTERVIEW_REMINDER_HOURS = 36;

/**
 * Emails both sides once before a confirmed interview. The daily run looks 36 hours
 * ahead, so every interview is covered by at least one run even when runs drift, and
 * the claim on `reminderSentAt` keeps it to a single reminder.
 */
export async function sendInterviewReminders(now = new Date()) {
  const due = await prisma.interview.findMany({
    where: {
      status: "CONFIRMED",
      reminderSentAt: null,
      scheduledAt: { gt: now, lte: new Date(now.getTime() + INTERVIEW_REMINDER_HOURS * 60 * 60 * 1000) },
      application: { status: { not: "WITHDRAWN" }, candidate: { status: "ACTIVE" }, employer: { status: "ACTIVE" } },
    },
    select: { id: true },
    take: 500,
  });
  let sent = 0;
  for (const interview of due) {
    // Claim first so two overlapping runs cannot both send it.
    const claimed = await prisma.interview.updateMany({ where: { id: interview.id, status: "CONFIRMED", reminderSentAt: null }, data: { reminderSentAt: now } });
    if (!claimed.count) continue;
    await notifyInterview(interview.id, "reminder");
    sent += 1;
  }
  return sent;
}
