import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { fail } from "../errors";
import { notifyNewMessage } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import type { Actor } from "./jobs";

/**
 * The private conversation between the employer and the candidate of one application.
 * Only those two accounts can read or write it: every query here is keyed on the
 * signed-in user being the application's `candidateId` or `employerId`.
 */
export const MESSAGE_MAX_LENGTH = 2000;
export const REPORT_REASON_MIN = 5;
export const REPORT_REASON_MAX = 500;

export type ThreadRole = "EMPLOYER" | "CANDIDATE";

const THREAD_APPLICATION = {
  id: true,
  status: true,
  jobId: true,
  candidateId: true,
  employerId: true,
  createdAt: true,
  job: { select: { id: true, title: true } },
  candidate: { select: { fullName: true, status: true } },
  employer: { select: { fullName: true, status: true, employerProfile: { select: { companyName: true } } } },
} satisfies Prisma.JobApplicationSelect;

/** The application, if the signed-in user is one of its two participants. */
export async function getParticipation(actor: Actor | null, applicationId: string) {
  if (!actor || !applicationId || (actor.userType !== "EMPLOYER" && actor.userType !== "CANDIDATE")) return null;
  const role: ThreadRole = actor.userType;
  const application = await prisma.jobApplication.findFirst({
    where: role === "EMPLOYER" ? { id: applicationId, employerId: actor.id } : { id: applicationId, candidateId: actor.id },
    select: THREAD_APPLICATION,
  });
  return application ? { application, role } : null;
}

type Participation = NonNullable<Awaited<ReturnType<typeof getParticipation>>>;

/** Why this participant cannot send right now, or null when they can. */
export function sendingBlockedReason(participation: Participation, employerHasWritten: boolean) {
  const { application, role } = participation;
  if (application.status === "WITHDRAWN") return "This application was withdrawn, so the conversation is closed.";
  const other = role === "EMPLOYER" ? application.candidate : application.employer;
  if (other.status !== "ACTIVE") return "The other account is no longer active, so messages cannot be delivered.";
  // Employers open the conversation. This keeps candidates from messaging employers who have not engaged.
  if (role === "CANDIDATE" && !employerHasWritten) return "You can reply here once the employer sends the first message.";
  return null;
}

/** Everything the conversation page needs, or null when the user is not a participant. */
export async function getThread(actor: Actor | null, applicationId: string) {
  const participation = await getParticipation(actor, applicationId);
  if (!participation || !actor) return null;
  const { application, role } = participation;
  const otherId = role === "EMPLOYER" ? application.candidateId : application.employerId;
  const [messages, otherRead] = await Promise.all([
    prisma.applicationMessage.findMany({
      where: { applicationId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        senderId: true,
        body: true,
        removedAt: true,
        createdAt: true,
        // Only the viewer's own reports: neither side learns that the other reported something.
        reports: { where: { reporterId: actor.id }, select: { id: true } },
      },
      take: 500,
    }),
    prisma.messageThreadRead.findUnique({ where: { applicationId_userId: { applicationId, userId: otherId } }, select: { readAt: true } }),
  ]);
  const employerHasWritten = messages.some((message) => message.senderId === application.employerId);
  return {
    application,
    role,
    messages: messages.map((message) => ({
      id: message.id,
      // The text of a message removed by an administrator never reaches the page.
      body: message.removedAt ? "" : message.body,
      removed: message.removedAt !== null,
      /** The viewer already reported this message. */
      reported: message.reports.length > 0,
      createdAt: message.createdAt,
      mine: message.senderId === actor.id,
      /** The other participant opened the conversation after this message was sent. */
      seen: message.senderId === actor.id && otherRead !== null && otherRead.readAt >= message.createdAt,
    })),
    blockedReason: sendingBlockedReason(participation, employerHasWritten),
  };
}

export async function sendMessage(actor: Actor | null, input: { applicationId: string; body: string }, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const body = input.body.trim();
  if (!body) fail("Write a message before sending.");
  if (body.length > MESSAGE_MAX_LENGTH) fail(`A message must be ${MESSAGE_MAX_LENGTH.toLocaleString("en")} characters or fewer.`);
  const participation = await getParticipation(actor, input.applicationId);
  if (!participation) fail("Conversation not found.");
  const { application, role } = participation;
  const otherId = role === "EMPLOYER" ? application.candidateId : application.employerId;

  const employerHasWritten =
    role === "EMPLOYER" || Boolean(await prisma.applicationMessage.findFirst({ where: { applicationId: application.id, senderId: application.employerId }, select: { id: true } }));
  const blocked = sendingBlockedReason(participation, employerHasWritten);
  if (blocked) fail(blocked);
  await enforceRateLimit(rateLimitKey("message-send", actor.id), RATE_LIMITS.messageSend, now);

  // Email the other side only for the first message they have not read yet, so a burst
  // of messages is one email, not one each.
  const otherRead = await prisma.messageThreadRead.findUnique({
    where: { applicationId_userId: { applicationId: application.id, userId: otherId } },
    select: { readAt: true },
  });
  const alreadyWaiting = await prisma.applicationMessage.count({
    where: { applicationId: application.id, senderId: actor.id, ...(otherRead ? { createdAt: { gt: otherRead.readAt } } : {}) },
  });

  const [message] = await prisma.$transaction([
    prisma.applicationMessage.create({ data: { applicationId: application.id, senderId: actor.id, body, createdAt: now }, select: { id: true } }),
    // Writing in a conversation means you have seen it.
    prisma.messageThreadRead.upsert({
      where: { applicationId_userId: { applicationId: application.id, userId: actor.id } },
      create: { applicationId: application.id, userId: actor.id, readAt: now },
      update: { readAt: now },
    }),
  ]);
  if (!alreadyWaiting) await notifyNewMessage(application.id, role);
  return { id: message.id, jobId: application.jobId };
}

/** Records that the signed-in participant has seen the conversation up to now. */
export async function markThreadRead(actor: Actor | null, applicationId: string, now = new Date()) {
  const participation = await getParticipation(actor, applicationId);
  if (!participation || !actor) return false;
  await prisma.messageThreadRead.upsert({
    where: { applicationId_userId: { applicationId, userId: actor.id } },
    create: { applicationId, userId: actor.id, readAt: now },
    update: { readAt: now },
  });
  return true;
}

/**
 * Message totals and unread counts for a list of applications, for the signed-in user.
 * The caller passes ids from a query already scoped to that user; counting someone
 * else's thread here would reveal only numbers, but the pages never do it.
 */
export async function getThreadSummaries(userId: string, applicationIds: string[]) {
  const summaries: Record<string, { total: number; unread: number }> = {};
  if (!applicationIds.length) return summaries;
  const rows = await prisma.$queryRaw<{ applicationId: string; total: bigint; unread: bigint }[]>`
    SELECT m."applicationId",
           count(*) AS total,
           count(*) FILTER (WHERE m."senderId" <> ${userId} AND (r."readAt" IS NULL OR m."createdAt" > r."readAt")) AS unread
    FROM "ApplicationMessage" m
    LEFT JOIN "MessageThreadRead" r ON r."applicationId" = m."applicationId" AND r."userId" = ${userId}
    WHERE m."applicationId" IN (${Prisma.join(applicationIds)})
    GROUP BY m."applicationId"`;
  for (const row of rows) summaries[row.applicationId] = { total: Number(row.total), unread: Number(row.unread) };
  return summaries;
}

/** How many messages are waiting for this user across all their applications. */
export async function countUnreadMessages(actor: Actor) {
  const column = actor.userType === "EMPLOYER" ? Prisma.sql`a."employerId"` : Prisma.sql`a."candidateId"`;
  const rows = await prisma.$queryRaw<{ unread: bigint }[]>`
    SELECT count(*) AS unread
    FROM "ApplicationMessage" m
    JOIN "JobApplication" a ON a."id" = m."applicationId" AND ${column} = ${actor.id}
    LEFT JOIN "MessageThreadRead" r ON r."applicationId" = m."applicationId" AND r."userId" = ${actor.id}
    WHERE m."senderId" <> ${actor.id} AND (r."readAt" IS NULL OR m."createdAt" > r."readAt")`;
  return Number(rows[0]?.unread ?? 0);
}

/**
 * Reports a message to the administrators. Only a participant can report, and only a
 * message the other side wrote. The sender is not told. One report per message per person.
 */
export async function reportMessage(actor: Actor | null, input: { messageId: string; reason: string }, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const reason = input.reason.trim();
  if (reason.length < REPORT_REASON_MIN || reason.length > REPORT_REASON_MAX) {
    fail(`Tell us what is wrong with the message (${REPORT_REASON_MIN}–${REPORT_REASON_MAX} characters).`);
  }
  const message = input.messageId
    ? await prisma.applicationMessage.findUnique({ where: { id: input.messageId }, select: { id: true, senderId: true, removedAt: true, applicationId: true } })
    : null;
  // A message in someone else's conversation looks exactly like one that does not exist.
  const participation = message ? await getParticipation(actor, message.applicationId) : null;
  if (!message || !participation) fail("Message not found.");
  if (message.senderId === actor.id) fail("You cannot report your own message.");
  if (message.removedAt) fail("This message has already been removed.");
  await enforceRateLimit(rateLimitKey("message-report", actor.id), RATE_LIMITS.messageReport, now);
  try {
    await prisma.messageReport.create({ data: { messageId: message.id, reporterId: actor.id, reason, createdAt: now } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") fail("You have already reported this message.");
    throw error;
  }
  return { applicationId: message.applicationId };
}
