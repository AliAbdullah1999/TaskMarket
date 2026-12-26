import { createHash } from "node:crypto";
import { prisma } from "./db";
import { fail } from "./errors";

/**
 * Fixed-window rate limiting stored in PostgreSQL, so limits hold across
 * serverless instances and restarts. One atomic statement per check.
 */
export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  /** Failed-password guesses against one account. */
  loginPerAccount: { limit: 5, windowSeconds: 15 * 60 },
  /** All sign-in attempts from one network address. */
  loginPerIp: { limit: 30, windowSeconds: 15 * 60 },
  signupPerIp: { limit: 5, windowSeconds: 60 * 60 },
  passwordChange: { limit: 5, windowSeconds: 15 * 60 },
  /** Wrong authenticator or recovery codes for one account, at sign-in or during setup. */
  twoFactorCode: { limit: 5, windowSeconds: 15 * 60 },
  membershipRequest: { limit: 6, windowSeconds: 60 * 60 },
  /** Transfer requests and replacements for contact unlocks. An employer may hire a whole crew in one sitting. */
  unlockRequest: { limit: 60, windowSeconds: 60 * 60 },
  accountDeletion: { limit: 5, windowSeconds: 15 * 60 },
  /** Reset emails to one address; further requests in the window are silently ignored. */
  passwordResetPerEmail: { limit: 3, windowSeconds: 60 * 60 },
  passwordResetPerIp: { limit: 10, windowSeconds: 60 * 60 },
  verificationResend: { limit: 3, windowSeconds: 60 * 60 },
  /** Online checkouts one member may start. */
  checkoutStart: { limit: 10, windowSeconds: 60 * 60 },
  /** CV uploads by one candidate. */
  cvUpload: { limit: 10, windowSeconds: 60 * 60 },
  /** Job alerts one candidate may create or change. */
  jobAlertChange: { limit: 20, windowSeconds: 60 * 60 },
  /** Invitations one employer may send to candidates per day. */
  candidateInvites: { limit: 30, windowSeconds: 24 * 60 * 60 },
  /** Messages one member may send across all their conversations. */
  messageSend: { limit: 30, windowSeconds: 10 * 60 },
  /** Interview proposals, counter-proposals and cancellations by one member. Each one emails the other side. */
  interviewChange: { limit: 30, windowSeconds: 60 * 60 },
  /** Reports of messages by one member. Each one is read by an administrator. */
  messageReport: { limit: 10, windowSeconds: 24 * 60 * 60 },
  /** Verification requests one member may send. Each one is read by an administrator. */
  verificationSubmit: { limit: 6, windowSeconds: 24 * 60 * 60 },
  /** Portfolio uploads by one worker. */
  portfolioUpload: { limit: 30, windowSeconds: 60 * 60 },
  /** Reports about other accounts by one member. */
  abuseReport: { limit: 5, windowSeconds: 24 * 60 * 60 },
  /** Saving, moving and noting workers, and saved-search changes, by one employer. */
  savedChange: { limit: 300, windowSeconds: 60 * 60 },
  /** Wrong email confirmation codes for one account. */
  verificationCode: { limit: 6, windowSeconds: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

/** Keys never contain raw emails or addresses; they are hashed first. */
export function rateLimitKey(scope: string, subject: string) {
  return `${scope}:${createHash("sha256").update(subject.toLowerCase()).digest("hex").slice(0, 40)}`;
}

export async function consumeRateLimit(key: string, rule: RateLimitRule, now = new Date()) {
  // Timestamps are passed as ISO strings and cast to `timestamp`, which ignores the
  // zone suffix. That stores plain UTC, matching how Prisma reads and writes these
  // columns, whatever time zone the database session uses.
  const nowUtc = now.toISOString();
  const expiresUtc = new Date(now.getTime() + rule.windowSeconds * 1000).toISOString();
  const rows = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart", "expiresAt")
    VALUES (${key}, 1, ${nowUtc}::timestamp, ${expiresUtc}::timestamp)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${nowUtc}::timestamp THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."expiresAt" <= ${nowUtc}::timestamp THEN ${nowUtc}::timestamp ELSE "RateLimit"."windowStart" END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${nowUtc}::timestamp THEN ${expiresUtc}::timestamp ELSE "RateLimit"."expiresAt" END
    RETURNING "count", "expiresAt"`;
  const row = rows[0];
  const retryAfterSeconds = Math.max(1, Math.ceil((row.expiresAt.getTime() - now.getTime()) / 1000));
  return { allowed: row.count <= rule.limit, count: row.count, retryAfterSeconds };
}

export async function resetRateLimit(key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

export function tooManyAttempts(retryAfterSeconds: number): never {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  fail(`Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
}

export async function enforceRateLimit(key: string, rule: RateLimitRule, now = new Date()) {
  const result = await consumeRateLimit(key, rule, now);
  if (!result.allowed) tooManyAttempts(result.retryAfterSeconds);
}

/** Removes expired counters. Called opportunistically; safe to run at any time. */
export async function purgeExpiredRateLimits(now = new Date()) {
  await prisma.rateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
}
