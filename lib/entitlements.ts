import type { Prisma, PrismaClient, SubscriptionPlan } from "@prisma/client";
import {
  EMPLOYER_PLAN_ACCESS,
  EMPLOYER_PLAN_ORDER,
  type EmployerPlan,
  FREE_ACTIVE_JOB_LIMIT,
  FREE_APPLICATION_LIMIT,
  GROWTH_ACTIVE_JOB_LIMIT,
  RENEWAL_WINDOW_DAYS,
} from "./constants";
import { fail } from "./errors";
import { addDays, pktMonthStart, pktNextMonthStart } from "./time";

/**
 * The single source of truth for plan entitlements. Pages use these helpers to
 * render limits, and the services call them inside their transactions to enforce
 * the limits, so what the UI shows and what the server enforces cannot drift apart.
 */
export type Db = PrismaClient | Prisma.TransactionClient;

/** One plan, or a group of plans of which any counts (the employer plans). */
export type PlanChoice = SubscriptionPlan | readonly SubscriptionPlan[];

const planFilter = (plan: PlanChoice) => (typeof plan === "string" ? plan : { in: [...plan] });

/** Higher is better. Plans outside the employer ladder all rank the same. */
export function planRank(plan: SubscriptionPlan) {
  return (EMPLOYER_PLAN_ORDER as readonly string[]).indexOf(plan);
}

export function isEmployerPlan(plan: string): plan is EmployerPlan {
  return (EMPLOYER_PLAN_ORDER as readonly string[]).includes(plan);
}

/** A membership grants benefits only while it is ACTIVE and `now` is inside its paid period. */
export function activeMembershipWhere(userId: string, plan: PlanChoice, now: Date): Prisma.SubscriptionWhereInput {
  return {
    userId,
    plan: planFilter(plan),
    status: "ACTIVE",
    currentPeriodEnd: { gt: now },
    OR: [{ currentPeriodStart: null }, { currentPeriodStart: { lte: now } }],
  };
}

/** The member's active membership. With several plans to choose from, the highest one wins. */
export async function getActiveMembership(db: Db, userId: string, plan: PlanChoice, now = new Date()) {
  const rows = await db.subscription.findMany({ where: activeMembershipWhere(userId, plan, now), orderBy: { currentPeriodEnd: "desc" } });
  return rows.sort((a, b) => planRank(b.plan) - planRank(a.plan))[0] ?? null;
}

export async function hasActivePlan(db: Db, userId: string, plan: PlanChoice, now = new Date()) {
  return Boolean(
    await db.subscription.findFirst({ where: activeMembershipWhere(userId, plan, now), select: { id: true } }),
  );
}

/**
 * What the employer's current plan opens: the worker categories they may search and
 * unlock, and the service fee for each. Null without an active employer plan.
 */
export async function getEmployerAccess(db: Db, employerId: string, now = new Date()) {
  const rows = await db.subscription.findMany({ where: activeMembershipWhere(employerId, EMPLOYER_PLAN_ORDER, now), select: { plan: true } });
  const plan = rows.map((row) => row.plan).filter(isEmployerPlan).sort((a, b) => planRank(b) - planRank(a))[0];
  return plan ? { plan, ...EMPLOYER_PLAN_ACCESS[plan] } : null;
}

/** Jobs that are open and have not passed their expiry date. Compose with `AND: [...]`. */
export function activeJobWhere(now: Date): Prisma.JobWhereInput {
  return { status: "OPEN", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/**
 * Jobs the public may see and apply to: active listings whose employer account is in
 * good standing. Suspending an employer therefore hides all of their listings at once.
 */
export function publicJobWhere(now: Date): Prisma.JobWhereInput {
  return { AND: [activeJobWhere(now), { employer: { status: "ACTIVE" } }] };
}

/**
 * Applying, publishing and inviting need a confirmed email address: employers and
 * candidates contact each other by email, and it stops throwaway accounts being
 * used to get around the free plan limits.
 */
export async function assertEmailVerified(db: Db, userId: string, activity: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  if (!user?.emailVerifiedAt) {
    fail(`Please confirm your email address before ${activity}. Enter the code we emailed you, or send a new one from the banner at the top of the page.`);
  }
}

export function isJobAcceptingApplications(job: { status: string; expiresAt: Date | null }, now = new Date()) {
  return job.status === "OPEN" && (!job.expiresAt || job.expiresAt > now);
}

export async function getEmployerJobAllowance(db: Db, employerId: string, now = new Date()) {
  const [isGrowth, active] = await Promise.all([
    hasActivePlan(db, employerId, "EMPLOYER_GROWTH", now),
    db.job.count({ where: { AND: [{ employerId }, activeJobWhere(now)] } }),
  ]);
  const limit = isGrowth ? GROWTH_ACTIVE_JOB_LIMIT : FREE_ACTIVE_JOB_LIMIT;
  return { isGrowth, limit, active, remaining: Math.max(0, limit - active), canPublish: active < limit };
}

export async function getCandidateApplicationAllowance(db: Db, candidateId: string, now = new Date()) {
  const [isPro, used] = await Promise.all([
    hasActivePlan(db, candidateId, "CANDIDATE_PRO", now),
    // Every application in the PKT calendar month counts, whatever its later status, except
    // those a knockout question rejected automatically (unless the employer reconsidered).
    db.jobApplication.count({ where: { candidateId, createdAt: { gte: pktMonthStart(now) }, autoRejectedAt: null } }),
  ]);
  const limit = isPro ? null : FREE_APPLICATION_LIMIT;
  return {
    isPro,
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    canApply: limit === null || used < limit,
    resetsAt: pktNextMonthStart(now),
  };
}

/** Any employer plan opens the worker search; which workers it shows depends on the plan (getEmployerAccess). */
export function canSearchCandidates(db: Db, employerId: string, now = new Date()) {
  return hasActivePlan(db, employerId, EMPLOYER_PLAN_ORDER, now);
}

/** Bulk status updates and the advanced applicant filters (skills, experience, screening answers, rating). */
export function canUseAdvancedReview(db: Db, employerId: string, now = new Date()) {
  return hasActivePlan(db, employerId, "EMPLOYER_GROWTH", now);
}

/**
 * Marks memberships whose paid period has ended as EXPIRED. Entitlement checks
 * already ignore lapsed memberships by date, so this only keeps status and
 * history accurate; running it late never grants extra access.
 */
export async function expireLapsedMemberships(db: Db, now = new Date()) {
  const result = await db.subscription.updateMany({
    where: { status: "ACTIVE", currentPeriodEnd: { lte: now } },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

/**
 * Everything a member page needs to describe a user's plan state. Pass the employer plans
 * together: `active` is then the highest one the member currently holds.
 */
export async function getMembershipOverview(db: Db, userId: string, plan: PlanChoice, now = new Date()) {
  const [active, upcoming, pending, history] = await Promise.all([
    getActiveMembership(db, userId, plan, now),
    db.subscription.findFirst({
      where: { userId, plan: planFilter(plan), status: "ACTIVE", currentPeriodStart: { gt: now } },
      orderBy: { currentPeriodStart: "asc" },
    }),
    db.subscription.findFirst({ where: { userId, status: "REQUESTED" }, orderBy: { createdAt: "desc" } }),
    db.subscription.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const renewalOpensAt = active?.currentPeriodEnd ? addDays(active.currentPeriodEnd, -RENEWAL_WINDOW_DAYS) : null;
  const inRenewalWindow = renewalOpensAt !== null && now >= renewalOpensAt;
  const canRequest = !pending && !upcoming && (!active || inRenewalWindow);
  /** Whether this member may start the given plan now: a renewal in the last days, or a move to a higher plan at any time. */
  const canStart = (target: SubscriptionPlan) => !pending && (!active || planRank(target) > planRank(active.plan) || (inRenewalWindow && !upcoming));
  return { active, upcoming, pending, history, renewalOpensAt, canRequest, canStart };
}
