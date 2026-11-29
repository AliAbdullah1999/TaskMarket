import { createHmac, timingSafeEqual } from "node:crypto";
import { CITIES, JOB_CATEGORIES } from "../constants";
import { prisma } from "../db";
import { assertEmailVerified } from "../entitlements";
import { fail } from "../errors";
import { notifyJobAlertDigest } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { secretKey } from "../secrets";
import { assertSingleLine } from "../text";
import { serializable } from "../transactions";
import { type Actor, jobSearchWhere } from "./jobs";

export const MAX_JOB_ALERTS = 5;
/** At most this many listings are named in one email; the rest are a click away in the search. */
export const ALERT_EMAIL_JOB_LIMIT = 10;

export type JobAlertInput = { keyword: string; category: string; city: string };

function requireCandidate(actor: Actor | null): asserts actor is Actor {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE") fail("Job alerts are available to candidate accounts.");
}

/** A short description of what an alert matches, for pages and emails. */
export function describeJobAlert(alert: { keyword: string | null; category: string | null; city: string | null }) {
  const parts = [alert.keyword ? `“${alert.keyword}”` : null, alert.category, alert.city].filter(Boolean);
  return parts.length ? parts.join(" · ") : "All new jobs";
}

/** The jobs search that shows what an alert matches. */
export function jobAlertSearchPath(alert: { keyword: string | null; category: string | null; city: string | null }) {
  const query = new URLSearchParams();
  if (alert.keyword) query.set("q", alert.keyword);
  if (alert.category) query.set("category", alert.category);
  if (alert.city) query.set("city", alert.city);
  const text = query.toString();
  return text ? `/jobs?${text}` : "/jobs";
}

/**
 * Saves a search as an alert. Alerts are emailed, so the address must be confirmed first:
 * otherwise an account registered with someone else's address could send them mail.
 */
export async function createJobAlert(actor: Actor | null, input: JobAlertInput, now = new Date()) {
  requireCandidate(actor);
  const keyword = input.keyword.trim().replace(/\s+/g, " ");
  if (keyword.length > 100) fail("Keyword must be 100 characters or fewer.");
  assertSingleLine(keyword, "Keyword");
  const category = (JOB_CATEGORIES as readonly string[]).includes(input.category) ? input.category : "";
  const city = (CITIES as readonly string[]).includes(input.city) ? input.city : "";
  if (input.category && !category) fail("Choose a valid job category.");
  if (input.city && !city) fail("Choose a valid city.");

  await enforceRateLimit(rateLimitKey("job-alert", actor.id), RATE_LIMITS.jobAlertChange);

  return serializable(async (tx) => {
    await assertEmailVerified(tx, actor.id, "creating a job alert");
    const existing = await tx.jobAlert.findMany({ where: { userId: actor.id }, select: { keyword: true, category: true, city: true } });
    const same = existing.some(
      (alert) => (alert.keyword ?? "").toLowerCase() === keyword.toLowerCase() && (alert.category ?? "") === category && (alert.city ?? "") === city,
    );
    if (same) fail("You already have an alert for this search.");
    if (existing.length >= MAX_JOB_ALERTS) fail(`You can have up to ${MAX_JOB_ALERTS} job alerts. Remove one to add another.`);
    return tx.jobAlert.create({
      data: { userId: actor.id, keyword: keyword || null, category: category || null, city: city || null, lastCheckedAt: now },
      select: { id: true },
    });
  }, "Your alerts changed at the same time. Please try again.");
}

export async function deleteJobAlert(actor: Actor | null, alertId: string) {
  requireCandidate(actor);
  const removed = await prisma.jobAlert.deleteMany({ where: { id: alertId, userId: actor.id } });
  if (!removed.count) fail("This alert has already been removed.");
}

export function listJobAlerts(userId: string) {
  return prisma.jobAlert.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
}

function signUnsubscribe(userId: string) {
  return createHmac("sha256", secretKey("SESSION_SECRET")).update(`job-alerts-off:${userId}`).digest("base64url");
}

/**
 * The token in the "stop these emails" link. It works without signing in, because people
 * open it from their inbox, and it can do exactly one thing: remove that member's alerts.
 */
export function alertUnsubscribeToken(userId: string) {
  return `${userId}.${signUnsubscribe(userId)}`;
}

function readUnsubscribeToken(token: string) {
  const [userId, signature] = token.split(".");
  if (!userId || !signature) return null;
  const expected = Buffer.from(signUnsubscribe(userId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
}

/** How many alerts the link would remove; null when the link is not genuine. No side effects. */
export async function getAlertUnsubscribeState(token: string) {
  const userId = readUnsubscribeToken(token);
  return userId ? prisma.jobAlert.count({ where: { userId } }) : null;
}

export async function unsubscribeFromJobAlerts(token: string) {
  const userId = readUnsubscribeToken(token);
  if (!userId) fail("This link is not valid. Sign in and remove your alerts from the Job alerts page.");
  const removed = await prisma.jobAlert.deleteMany({ where: { userId } });
  return removed.count;
}

/**
 * Emails each candidate one message listing the jobs published since their alerts were
 * last checked. Run once a day by the maintenance job. A member's alerts are locked and
 * marked as checked before their jobs are collected, so two overlapping runs cannot both
 * email the same member.
 */
export async function sendJobAlertDigests(now = new Date()) {
  const members = await prisma.user.findMany({
    where: { status: "ACTIVE", userType: "CANDIDATE", emailVerifiedAt: { not: null }, jobAlerts: { some: { lastCheckedAt: { lt: now } } } },
    select: { id: true, fullName: true, email: true },
    orderBy: { id: "asc" },
    take: 1000,
  });

  let emails = 0;
  for (const member of members) {
    const found = new Map<string, { id: string; title: string; city: string; company: string }>();
    const due = await prisma.$transaction(async (tx) => {
      // Row locks taken in a fixed order: a second run waits here, then finds nothing left to do.
      await tx.$queryRaw`SELECT "id" FROM "JobAlert" WHERE "userId" = ${member.id} ORDER BY "id" FOR UPDATE`;
      const alerts = await tx.jobAlert.findMany({ where: { userId: member.id, lastCheckedAt: { lt: now } }, orderBy: { createdAt: "asc" } });
      if (alerts.length) await tx.jobAlert.updateMany({ where: { id: { in: alerts.map((alert) => alert.id) } }, data: { lastCheckedAt: now } });
      return alerts;
    });
    for (const alert of due) {
      const jobs = await prisma.job.findMany({
        where: {
          AND: [
            jobSearchWhere({ q: alert.keyword, category: alert.category, city: alert.city }, now),
            { createdAt: { gt: alert.lastCheckedAt, lte: now } },
            // Nothing the candidate has already applied to.
            { applications: { none: { candidateId: member.id } } },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: ALERT_EMAIL_JOB_LIMIT,
        select: { id: true, title: true, city: true, employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } } },
      });
      for (const job of jobs) {
        found.set(job.id, { id: job.id, title: job.title, city: job.city, company: job.employer.employerProfile?.companyName ?? job.employer.fullName });
      }
    }
    if (!found.size) continue;
    await notifyJobAlertDigest({
      to: member.email,
      fullName: member.fullName,
      jobs: [...found.values()].slice(0, ALERT_EMAIL_JOB_LIMIT),
      unsubscribeToken: alertUnsubscribeToken(member.id),
    });
    emails += 1;
  }
  return emails;
}
