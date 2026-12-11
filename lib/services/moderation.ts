import { prisma } from "../db";
import { fail } from "../errors";
import { notifyJobRemoved } from "../notifications";
import type { Actor } from "./jobs";
import { logAdminAction, requireAdmin } from "./memberships";

/**
 * Takes a job listing down. The listing becomes ARCHIVED: it disappears from public
 * pages, stops accepting applications and can no longer be edited. Applications
 * already received are kept. The employer is told the reason, and the action is audited.
 */
export async function removeJobAsAdmin(actor: Actor | null, input: { jobId: string; reason: string }) {
  requireAdmin(actor);
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 500) fail("Enter the reason for removal (5–500 characters). It is sent to the employer.");

  await prisma.$transaction(async (tx) => {
    const job = await tx.job.findUnique({ where: { id: input.jobId }, select: { id: true, status: true, employerId: true, title: true } });
    if (!job) fail("Job not found.");
    const updated = await tx.job.updateMany({
      where: { id: job.id, status: { not: "ARCHIVED" } },
      data: { status: "ARCHIVED", removedReason: reason },
    });
    if (!updated.count) fail("This listing has already been removed.");
    await logAdminAction(tx, actor.id, "JOB_REMOVED", { type: "Job", id: job.id }, {
      employerId: job.employerId,
      title: job.title,
      previousStatus: job.status,
      reason,
    });
  });
  await notifyJobRemoved(input.jobId);
}

export const REPORT_DECISIONS = ["remove", "dismiss"] as const;

/** Open reports, oldest first, with only the reported message and the two people involved. */
export function listOpenMessageReports(actor: Actor | null, take = 50) {
  requireAdmin(actor);
  return prisma.messageReport.findMany({
    where: { status: "OPEN" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take,
    select: {
      id: true,
      reason: true,
      createdAt: true,
      reporter: { select: { fullName: true, email: true, userType: true } },
      message: {
        select: {
          body: true,
          createdAt: true,
          sender: { select: { fullName: true, email: true, userType: true, status: true } },
          application: { select: { job: { select: { id: true, title: true } } } },
        },
      },
    },
  });
}

export function countOpenMessageReports() {
  return prisma.messageReport.count({ where: { status: "OPEN" } });
}

/**
 * Closes a report. "remove" hides the message from both participants and closes every
 * open report about it; "dismiss" closes this report and leaves the message alone.
 * Suspending the sender is a separate decision, made on the accounts page.
 */
export async function resolveMessageReport(actor: Actor | null, input: { reportId: string; decision: string; note?: string }, now = new Date()) {
  requireAdmin(actor);
  const decision = REPORT_DECISIONS.find((value) => value === input.decision);
  if (!decision) fail("Choose whether to remove the message or dismiss the report.");
  const note = (input.note ?? "").trim().slice(0, 500) || null;

  return prisma.$transaction(async (tx) => {
    const report = await tx.messageReport.findUnique({
      where: { id: input.reportId },
      select: { id: true, status: true, messageId: true, message: { select: { senderId: true, applicationId: true } } },
    });
    if (!report) fail("Report not found.");
    const resolution = { resolvedById: actor.id, resolvedAt: now, resolutionNote: note };
    if (decision === "dismiss") {
      const closed = await tx.messageReport.updateMany({ where: { id: report.id, status: "OPEN" }, data: { status: "DISMISSED", ...resolution } });
      if (!closed.count) fail("This report has already been reviewed.");
      await logAdminAction(tx, actor.id, "MESSAGE_REPORT_DISMISSED", { type: "MessageReport", id: report.id }, { messageId: report.messageId, note });
    } else {
      const closed = await tx.messageReport.updateMany({ where: { messageId: report.messageId, status: "OPEN" }, data: { status: "ACTIONED", ...resolution } });
      if (!closed.count) fail("This report has already been reviewed.");
      await tx.applicationMessage.updateMany({ where: { id: report.messageId, removedAt: null }, data: { removedAt: now } });
      // The message text stays out of the audit log; the ids are enough to find it.
      await logAdminAction(tx, actor.id, "MESSAGE_REMOVED", { type: "ApplicationMessage", id: report.messageId }, {
        senderId: report.message.senderId,
        applicationId: report.message.applicationId,
        reportsClosed: closed.count,
        note,
      });
    }
    return { decision, applicationId: report.message.applicationId };
  });
}
