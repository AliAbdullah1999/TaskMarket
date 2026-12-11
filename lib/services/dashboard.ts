import type { ApplicationStatus } from "@prisma/client";
import { prisma } from "../db";
import { activeJobWhere, publicJobWhere } from "../entitlements";
import { PKT_OFFSET_MS, addDays } from "../time";
import { countUnreadMessages } from "./messages";

/**
 * Figures for the two workspace dashboards. Every query is keyed on the signed-in
 * member's own id, so a dashboard can only ever describe that member's own activity.
 */
export const PIPELINE_ORDER: ApplicationStatus[] = ["SUBMITTED", "REVIEWING", "SHORTLISTED", "HIRED", "REJECTED", "WITHDRAWN"];
export const TREND_DAYS = 14;
const EXPIRING_SOON_DAYS = 7;

type Side = "candidate" | "employer";

/** The calendar day in Pakistan that an instant falls on, as YYYY-MM-DD. */
export function pktDayKey(date: Date) {
  return new Date(date.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 10);
}

async function statusCounts(side: Side, userId: string) {
  const groups = await prisma.jobApplication.groupBy({
    by: ["status"],
    where: side === "candidate" ? { candidateId: userId } : { employerId: userId },
    _count: { _all: true },
  });
  const counts = Object.fromEntries(PIPELINE_ORDER.map((status) => [status, 0])) as Record<ApplicationStatus, number>;
  for (const group of groups) counts[group.status] = group._count._all;
  const total = PIPELINE_ORDER.reduce((sum, status) => sum + counts[status], 0);
  return { counts, total, open: counts.SUBMITTED + counts.REVIEWING + counts.SHORTLISTED };
}

/** Interviews that are still live: proposed and waiting for an answer, or confirmed and not yet past. */
async function liveInterviews(side: Side, userId: string, now: Date) {
  const rows = await prisma.interview.findMany({
    where: {
      application: side === "candidate" ? { candidateId: userId } : { employerId: userId },
      OR: [{ status: "PROPOSED" }, { status: "CONFIRMED", scheduledAt: { gt: now } }],
    },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
    take: 20,
    select: {
      id: true,
      status: true,
      awaiting: true,
      mode: true,
      scheduledAt: true,
      application: {
        select: {
          id: true,
          job: { select: { title: true } },
          candidate: { select: { fullName: true } },
          employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } },
        },
      },
    },
  });
  const mine = side === "candidate" ? "CANDIDATE" : "EMPLOYER";
  const items = rows.map((row) => ({
    id: row.id,
    applicationId: row.application.id,
    jobTitle: row.application.job.title,
    withName: side === "candidate" ? row.application.employer.employerProfile?.companyName ?? row.application.employer.fullName : row.application.candidate.fullName,
    mode: row.mode,
    scheduledAt: row.scheduledAt,
    confirmed: row.status === "CONFIRMED",
    /** Proposed times are on the table and it is this member's turn to answer. */
    needsAnswer: row.status === "PROPOSED" && row.awaiting === mine,
  }));
  return {
    upcoming: items.filter((item) => item.confirmed),
    needAnswer: items.filter((item) => item.needsAnswer),
    waitingOnOther: items.filter((item) => !item.confirmed && !item.needsAnswer),
  };
}

export async function getCandidateDashboard(candidateId: string, now = new Date()) {
  const [pipeline, interviews, unreadMessages, openInvitations, profile, cv] = await Promise.all([
    statusCounts("candidate", candidateId),
    liveInterviews("candidate", candidateId, now),
    countUnreadMessages({ id: candidateId, userType: "CANDIDATE" }),
    // Invitations the candidate can still act on: the job is open and they have not applied.
    prisma.jobInvitation.count({ where: { candidateId, job: { AND: [publicJobWhere(now), { applications: { none: { candidateId } } }] } } }),
    prisma.candidateProfile.findUnique({ where: { userId: candidateId }, select: { headline: true, summary: true, skills: true, experienceYears: true, isPublic: true } }),
    prisma.candidateCv.findUnique({ where: { userId: candidateId }, select: { id: true } }),
  ]);
  const profileSteps = [
    { label: "Headline", done: Boolean(profile?.headline) },
    { label: "Summary", done: Boolean(profile?.summary) },
    { label: "At least three skills", done: (profile?.skills.length ?? 0) >= 3 },
    { label: "Years of experience", done: profile?.experienceYears != null },
    { label: "CV uploaded", done: cv !== null },
  ];
  return {
    pipeline,
    interviews,
    unreadMessages,
    openInvitations,
    profile: { steps: profileSteps, done: profileSteps.filter((step) => step.done).length, isPublic: profile?.isPublic ?? false, skills: profile?.skills.length ?? 0 },
  };
}

export async function getEmployerDashboard(employerId: string, now = new Date()) {
  const trendStart = addDays(now, -(TREND_DAYS - 1));
  const [pipeline, interviews, unreadMessages, recentDates, last30, previous30, openJobs] = await Promise.all([
    statusCounts("employer", employerId),
    liveInterviews("employer", employerId, now),
    countUnreadMessages({ id: employerId, userType: "EMPLOYER" }),
    // Bucketed by Pakistan day in code: the window is two weeks, so the rows are few.
    prisma.jobApplication.findMany({ where: { employerId, createdAt: { gte: addDays(now, -TREND_DAYS) } }, select: { createdAt: true }, take: 5000 }),
    prisma.jobApplication.count({ where: { employerId, createdAt: { gt: addDays(now, -30) } } }),
    prisma.jobApplication.count({ where: { employerId, createdAt: { gt: addDays(now, -60), lte: addDays(now, -30) } } }),
    prisma.job.findMany({
      where: { AND: [{ employerId }, activeJobWhere(now)] },
      orderBy: [{ expiresAt: "asc" }, { createdAt: "desc" }],
      take: 10,
      select: { id: true, title: true, city: true, expiresAt: true, _count: { select: { applications: true } } },
    }),
  ]);

  const perDay = new Map<string, number>();
  for (const { createdAt } of recentDates) perDay.set(pktDayKey(createdAt), (perDay.get(pktDayKey(createdAt)) ?? 0) + 1);
  const trend = Array.from({ length: TREND_DAYS }, (_, index) => {
    const date = addDays(trendStart, index);
    return { date, count: perDay.get(pktDayKey(date)) ?? 0 };
  });

  const jobIds = openJobs.map((job) => job.id);
  const perJob = jobIds.length
    ? await prisma.jobApplication.groupBy({ by: ["jobId", "status"], where: { jobId: { in: jobIds }, status: { in: ["SUBMITTED", "SHORTLISTED"] } }, _count: { _all: true } })
    : [];
  const countFor = (jobId: string, status: ApplicationStatus) => perJob.find((group) => group.jobId === jobId && group.status === status)?._count._all ?? 0;
  const soon = addDays(now, EXPIRING_SOON_DAYS);
  const jobs = openJobs.map((job) => ({
    id: job.id,
    title: job.title,
    city: job.city,
    expiresAt: job.expiresAt,
    daysLeft: job.expiresAt ? Math.max(0, Math.ceil((job.expiresAt.getTime() - now.getTime()) / 86_400_000)) : null,
    expiringSoon: job.expiresAt !== null && job.expiresAt <= soon,
    applicants: job._count.applications,
    unreviewed: countFor(job.id, "SUBMITTED"),
    shortlisted: countFor(job.id, "SHORTLISTED"),
  }));

  return {
    pipeline,
    interviews,
    unreadMessages,
    trend,
    trendTotal: trend.reduce((sum, day) => sum + day.count, 0),
    last30,
    previous30,
    jobs,
    expiringSoon: jobs.filter((job) => job.expiringSoon),
  };
}
