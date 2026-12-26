import type { Prisma, ReportCategory, ReportStatus } from "@prisma/client";
import { prisma } from "../db";
import { assertEmailVerified, getEmployerAccess } from "../entitlements";
import { fail } from "../errors";
import { notifyJobRemoved } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { serializable } from "../transactions";
import { createNotification } from "./inbox";
import type { Actor } from "./jobs";
import { logAdminAction, requireAdmin, setAccountStatus } from "./memberships";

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

/* ------------------------------------------------------------------------------------
 * Reports about accounts.
 *
 * A worker can report an employer who unlocked their contact details; an employer can
 * report a worker they can see or have unlocked. A report is only ever a request for an
 * administrator to look: nothing here suspends, hides or downgrades an account on its
 * own. Suspension stays the explicit, audited decision it already was (setAccountStatus).
 * ---------------------------------------------------------------------------------- */

export const WORKER_REPORT_CATEGORIES = ["HARASSMENT", "INAPPROPRIATE_CONTACT", "FAKE_EMPLOYER", "FRAUDULENT_OPPORTUNITY", "SUSPICIOUS_BEHAVIOR", "PRIVACY_VIOLATION"] as const;
export const EMPLOYER_REPORT_CATEGORIES = ["FAKE_PROFILE", "MISLEADING_CREDENTIALS", "INCORRECT_CONTACT", "DUPLICATE_ACCOUNT", "MISLEADING_EXPERIENCE"] as const;
export const reportCategoryLabels: Record<ReportCategory, string> = {
  HARASSMENT: "Harassment",
  INAPPROPRIATE_CONTACT: "Inappropriate contact",
  FAKE_EMPLOYER: "Fake employer",
  FRAUDULENT_OPPORTUNITY: "Fraudulent work offer",
  SUSPICIOUS_BEHAVIOR: "Suspicious behaviour",
  PRIVACY_VIOLATION: "Misuse of my contact details",
  FAKE_PROFILE: "Fake profile",
  MISLEADING_CREDENTIALS: "Misleading credentials",
  INCORRECT_CONTACT: "Contact details are wrong",
  DUPLICATE_ACCOUNT: "Duplicate account",
  MISLEADING_EXPERIENCE: "Misleading experience",
};
export const reportStatusMeta: Record<ReportStatus, { label: string; tone: "amber" | "blue" | "green" | "slate" }> = {
  OPEN: { label: "Waiting for review", tone: "amber" },
  IN_REVIEW: { label: "Being reviewed", tone: "blue" },
  ACTIONED: { label: "Reviewed: action taken", tone: "green" },
  DISMISSED: { label: "Reviewed: no action", tone: "slate" },
};
export const REPORT_DETAILS_MIN = 20;
export const REPORT_DETAILS_MAX = 2000;
export const ABUSE_REPORT_PAGE_SIZE = 20;
const OPEN_STATES: ReportStatus[] = ["OPEN", "IN_REVIEW"];

/**
 * Files a report. The reported account is never taken from the browser as a user id:
 * a worker names one of the unlocks of their own contact details, an employer names a
 * worker profile, and the account behind it is looked up here.
 */
export async function submitAbuseReport(
  actor: Actor | null,
  input: { category: string; details: string; unlockId?: string; profileId?: string },
  now = new Date(),
) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE" && actor.userType !== "EMPLOYER") fail("Only worker and employer accounts can file a report.");
  const details = input.details.trim();
  if (details.length < REPORT_DETAILS_MIN || details.length > REPORT_DETAILS_MAX) fail(`Describe what happened in ${REPORT_DETAILS_MIN}–${REPORT_DETAILS_MAX} characters.`);
  await assertEmailVerified(prisma, actor.id, "filing a report");

  let subjectId: string;
  let category: ReportCategory | undefined;
  if (actor.userType === "CANDIDATE") {
    category = WORKER_REPORT_CATEGORIES.find((value) => value === input.category);
    if (!category) fail("Choose what the report is about.");
    // Only an employer who actually received this worker's contact details can be reported by them.
    const unlock = input.unlockId
      ? await prisma.contactUnlock.findFirst({ where: { id: input.unlockId, candidateId: actor.id, status: "UNLOCKED" }, select: { employerId: true } })
      : null;
    if (!unlock) fail("Choose the employer this report is about.");
    subjectId = unlock.employerId;
  } else {
    category = EMPLOYER_REPORT_CATEGORIES.find((value) => value === input.category);
    if (!category) fail("Choose what the report is about.");
    const profile = input.profileId ? await prisma.candidateProfile.findUnique({ where: { id: input.profileId }, select: { id: true, userId: true, workType: true, isPublic: true, user: { select: { status: true } } } }) : null;
    if (!profile) fail("Worker not found.");
    const unlocked = await prisma.contactUnlock.findFirst({ where: { employerId: actor.id, candidateId: profile.userId, status: "UNLOCKED" }, select: { id: true } });
    if (!unlocked) {
      // Without an unlock the employer must at least be able to see this profile under their plan.
      const access = await getEmployerAccess(prisma, actor.id, now);
      const visible = access && profile.isPublic && profile.user.status === "ACTIVE" && (access.workTypes as readonly string[]).includes(profile.workType);
      if (!visible) fail("Worker not found.");
      if (category === "INCORRECT_CONTACT") fail("You can report wrong contact details only for a worker you have unlocked.");
    }
    subjectId = profile.userId;
  }

  await enforceRateLimit(rateLimitKey("abuse-report", actor.id), RATE_LIMITS.abuseReport, now);
  return serializable(async (tx) => {
    const open = await tx.abuseReport.findFirst({ where: { reporterId: actor.id, subjectId, status: { in: OPEN_STATES } }, select: { id: true } });
    if (open) fail("You already have a report about this account waiting for review. We will look at it as soon as we can.");
    return tx.abuseReport.create({ data: { reporterId: actor.id, subjectId, category: category!, details }, select: { id: true } });
  }, "Your report was sent twice at the same time. Refresh the page to see it.");
}

/** The signed-in member's own reports. The reported account is described without any contact details. */
export async function listMyAbuseReports(actor: Actor | null) {
  if (!actor) return [];
  const reports = await prisma.abuseReport.findMany({
    where: { reporterId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true, category: true, details: true, status: true, createdAt: true, resolvedAt: true,
      subject: { select: { userType: true, fullName: true, businessName: true, city: true, candidateProfile: { select: { id: true, headline: true } }, employerProfile: { select: { companyName: true } } } },
    },
  });
  return reports.map(({ subject, ...report }) => ({
    ...report,
    // A worker is named to an employer only by profile headline and reference; the name is behind the unlock.
    subjectLabel: subject.userType === "EMPLOYER"
      ? subject.employerProfile?.companyName || subject.businessName || subject.fullName
      : subject.candidateProfile?.headline || "Worker",
    subjectProfileId: subject.userType === "CANDIDATE" ? subject.candidateProfile?.id ?? null : null,
  }));
}

/** Employers who hold this worker's contact details: the only accounts a worker can report. */
export async function listReportableEmployers(actor: Actor | null) {
  if (actor?.userType !== "CANDIDATE") return [];
  const unlocks = await prisma.contactUnlock.findMany({
    where: { candidateId: actor.id, status: "UNLOCKED" },
    orderBy: [{ unlockedAt: "desc" }, { id: "asc" }],
    take: 100,
    select: { id: true, unlockedAt: true, employer: { select: { fullName: true, businessName: true, city: true, employerProfile: { select: { companyName: true, verified: true } } } } },
  });
  return unlocks.map((unlock) => ({
    unlockId: unlock.id,
    unlockedAt: unlock.unlockedAt,
    name: unlock.employer.employerProfile?.companyName || unlock.employer.businessName || unlock.employer.fullName,
    city: unlock.employer.city,
    verified: Boolean(unlock.employer.employerProfile?.verified),
  }));
}

export function countOpenAbuseReports() {
  return prisma.abuseReport.count({ where: { status: { in: OPEN_STATES } } });
}

const ABUSE_REPORT_STATUSES = ["OPEN", "IN_REVIEW", "ACTIONED", "DISMISSED"] as const;
const PERSON = { id: true, fullName: true, email: true, phone: true, userType: true, status: true, city: true, businessName: true, createdAt: true } as const;

export async function listAbuseReports(actor: Actor | null, filter: { status?: string; category?: string; page?: number } = {}) {
  requireAdmin(actor);
  const status = ABUSE_REPORT_STATUSES.find((value) => value === filter.status);
  const category = [...WORKER_REPORT_CATEGORIES, ...EMPLOYER_REPORT_CATEGORIES].find((value) => value === filter.category);
  const where: Prisma.AbuseReportWhereInput = {
    status: status ?? (filter.status === "all" ? undefined : { in: OPEN_STATES }),
    ...(category ? { category } : {}),
  };
  const total = await prisma.abuseReport.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / ABUSE_REPORT_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(filter.page ?? 1) || 1), pageCount);
  const items = await prisma.abuseReport.findMany({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (page - 1) * ABUSE_REPORT_PAGE_SIZE,
    take: ABUSE_REPORT_PAGE_SIZE,
    select: {
      id: true, category: true, details: true, status: true, createdAt: true, resolvedAt: true, resolutionNote: true,
      reporter: { select: PERSON },
      subject: { select: PERSON },
      assignedTo: { select: { id: true, fullName: true } },
      resolvedBy: { select: { fullName: true } },
      notes: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, body: true, createdAt: true, author: { select: { fullName: true } } } },
    },
  });
  const signals = await accountSignals(items.flatMap((item) => [item.subject, item.reporter]));
  return { items: items.map((item) => ({ ...item, subjectSignals: signals.get(item.subject.id) ?? [], reporterSignals: signals.get(item.reporter.id) ?? [] })), total, page, pageCount };
}

/**
 * Facts that help an administrator weigh a report. They are shown next to the report
 * and nothing else: no signal changes an account by itself.
 */
async function accountSignals(people: { id: string; phone: string | null; userType: string }[], now = new Date()) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const ids = [...byId.keys()];
  const result = new Map<string, string[]>(ids.map((id) => [id, []]));
  if (!ids.length) return result;
  const add = (id: string, signal: string) => result.get(id)?.push(signal);

  const [about, filed, phones, unlocks, cnics] = await Promise.all([
    prisma.abuseReport.groupBy({ by: ["subjectId", "status"], where: { subjectId: { in: ids } }, _count: { _all: true } }),
    prisma.abuseReport.groupBy({ by: ["reporterId", "status"], where: { reporterId: { in: ids } }, _count: { _all: true } }),
    prisma.user.groupBy({ by: ["phone", "userType"], where: { phone: { in: people.map((person) => person.phone).filter((phone): phone is string => Boolean(phone)) } }, _count: { _all: true } }),
    prisma.contactUnlock.groupBy({ by: ["employerId"], where: { employerId: { in: ids }, createdAt: { gte: new Date(now.getTime() - 86_400_000) } }, _count: { _all: true } }),
    prisma.verificationRequest.findMany({ where: { userId: { in: ids }, kind: "IDENTITY", cnicHash: { not: null } }, select: { userId: true, cnicHash: true } }),
  ]);

  for (const id of ids) {
    const total = about.filter((row) => row.subjectId === id).reduce((sum, row) => sum + row._count._all, 0);
    const upheld = about.filter((row) => row.subjectId === id && row.status === "ACTIONED").reduce((sum, row) => sum + row._count._all, 0);
    if (total > 1) add(id, `${total} reports about this account${upheld ? `, ${upheld} upheld` : ""}`);
    const sent = filed.filter((row) => row.reporterId === id).reduce((sum, row) => sum + row._count._all, 0);
    const dismissed = filed.filter((row) => row.reporterId === id && row.status === "DISMISSED").reduce((sum, row) => sum + row._count._all, 0);
    if (dismissed >= 3) add(id, `${dismissed} of this account's ${sent} reports were dismissed`);
    const person = byId.get(id)!;
    // A linked worker and employer account share one phone by design, so only the same kind of account counts.
    const samePhone = person.phone ? phones.find((row) => row.phone === person.phone && row.userType === person.userType)?._count._all ?? 0 : 0;
    if (samePhone > 1) add(id, `${samePhone} ${person.userType === "EMPLOYER" ? "employer" : "worker"} accounts use this mobile number`);
    const recentUnlocks = unlocks.find((row) => row.employerId === id)?._count._all ?? 0;
    if (recentUnlocks >= 10) add(id, `${recentUnlocks} contact unlocks started in the last 24 hours`);
  }
  const hashes = [...new Set(cnics.map((row) => row.cnicHash!))];
  if (hashes.length) {
    const sharing = await prisma.verificationRequest.findMany({ where: { cnicHash: { in: hashes } }, distinct: ["userId", "cnicHash"], select: { userId: true, cnicHash: true } });
    for (const id of ids) {
      const own = new Set(cnics.filter((row) => row.userId === id).map((row) => row.cnicHash));
      const others = new Set(sharing.filter((row) => own.has(row.cnicHash) && row.userId !== id).map((row) => row.userId));
      if (others.size) add(id, `The CNIC submitted by this account was also submitted by ${others.size} other account${others.size === 1 ? "" : "s"}`);
    }
  }
  return result;
}

/** Takes a report for review: it shows as "being reviewed" to the reporter and is assigned to this administrator. */
export async function assignAbuseReport(actor: Actor | null, reportId: string) {
  requireAdmin(actor);
  await prisma.$transaction(async (tx) => {
    const updated = await tx.abuseReport.updateMany({ where: { id: reportId, status: { in: OPEN_STATES } }, data: { status: "IN_REVIEW", assignedToId: actor.id } });
    if (!updated.count) fail("This report has already been reviewed.");
    await logAdminAction(tx, actor.id, "ABUSE_REPORT_ASSIGNED", { type: "AbuseReport", id: reportId });
  });
}

/** An internal note. Never shown to the reporter or to the reported account. */
export async function addAbuseReportNote(actor: Actor | null, input: { reportId: string; body: string }) {
  requireAdmin(actor);
  const body = input.body.trim();
  if (body.length < 2 || body.length > 1000) fail("Write a note of 2–1000 characters.");
  const report = await prisma.abuseReport.findUnique({ where: { id: input.reportId }, select: { id: true } });
  if (!report) fail("Report not found.");
  await prisma.abuseReportNote.create({ data: { reportId: report.id, authorId: actor.id, body } });
}

export const ABUSE_REPORT_DECISIONS = ["action", "dismiss"] as const;

/**
 * Closes a report. "action" records that the report was upheld; suspending the reported
 * account is a separate box the administrator must tick, and goes through the same
 * audited setAccountStatus as the accounts page. The reporter is told only that the
 * report was reviewed.
 */
export async function resolveAbuseReport(actor: Actor | null, input: { reportId: string; decision: string; note: string; suspend?: boolean }, now = new Date()) {
  requireAdmin(actor);
  const decision = ABUSE_REPORT_DECISIONS.find((value) => value === input.decision);
  if (!decision) fail("Choose whether to uphold or dismiss the report.");
  const note = input.note.trim();
  if (note.length < 5 || note.length > 500) fail("Record the reason for the decision (5–500 characters). It is kept in the audit log.");
  if (input.suspend && decision !== "action") fail("An account can be suspended only when the report is upheld.");

  const report = await prisma.$transaction(async (tx) => {
    const found = await tx.abuseReport.findUnique({ where: { id: input.reportId }, select: { id: true, reporterId: true, subjectId: true, category: true, subject: { select: { status: true, userType: true } } } });
    if (!found) fail("Report not found.");
    const closed = await tx.abuseReport.updateMany({
      where: { id: found.id, status: { in: OPEN_STATES } },
      data: { status: decision === "action" ? "ACTIONED" : "DISMISSED", resolvedById: actor.id, resolvedAt: now, resolutionNote: note },
    });
    if (!closed.count) fail("This report has already been reviewed.");
    await logAdminAction(tx, actor.id, decision === "action" ? "ABUSE_REPORT_UPHELD" : "ABUSE_REPORT_DISMISSED", { type: "AbuseReport", id: found.id }, {
      subjectId: found.subjectId, reporterId: found.reporterId, category: found.category, note, suspend: Boolean(input.suspend),
    });
    await createNotification(tx, {
      userId: found.reporterId,
      kind: "REPORT",
      title: "Your report has been reviewed",
      body: "Thank you for telling us. An administrator has reviewed your report and taken the steps they judged right. We do not share the outcome for another account.",
      href: "/reports",
    });
    return found;
  });
  if (input.suspend && report.subject.status === "ACTIVE" && report.subject.userType !== "ADMIN") {
    await setAccountStatus(actor, { userId: report.subjectId, status: "SUSPENDED" });
  }
  return { decision, suspended: Boolean(input.suspend) };
}
