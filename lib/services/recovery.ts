import { createHash, randomBytes, randomInt } from "node:crypto";
import type { AuthTokenPurpose } from "@prisma/client";
import { APP_NAME } from "../constants";
import { prisma } from "../db";
import { appUrl, sendEmail } from "../email";
import { fail } from "../errors";
import { hashPassword } from "../password";
import { RATE_LIMITS, consumeRateLimit, enforceRateLimit, rateLimitKey, resetRateLimit } from "../rate-limit";
import { validatePassword } from "./accounts";
import type { Actor } from "./jobs";
import { accountIdsSharingPassword } from "./linked-accounts";

const RESET_TTL_MS = 60 * 60 * 1000;
/** A six-digit code is short, so it lives briefly and wrong guesses are limited. */
export const VERIFY_CODE_MINUTES = 30;

/** Bound to the account, so the same six digits issued to two people are different records. */
function hashCode(userId: string, code: string) {
  return hashToken(`email-code:${userId}:${code}`);
}

/** Only this hash is stored, so a database leak does not yield usable links. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a single-use token, replacing any unused token of the same kind for that user. */
async function issueToken(userId: string, purpose: AuthTokenPurpose, ttlMs: number, now: Date) {
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, purpose, usedAt: null } }),
    prisma.authToken.create({ data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + ttlMs) } }),
  ]);
  return token;
}

async function findUsableToken(token: string, purpose: AuthTokenPurpose, now: Date) {
  if (!token || token.length > 200) return null;
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, userType: true, status: true, emailVerifiedAt: true } } },
  });
  if (!record || record.purpose !== purpose) return null;
  return { record, usable: !record.usedAt && record.expiresAt > now };
}

/** Emails a verification link. Does nothing for an address that is already verified. */
export async function sendVerificationEmail(userId: string, now = new Date()) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, fullName: true, emailVerifiedAt: true } });
  if (!user || user.emailVerifiedAt) return false;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, purpose: "EMAIL_VERIFICATION", usedAt: null } }),
    prisma.authToken.create({ data: { userId, purpose: "EMAIL_VERIFICATION", tokenHash: hashCode(userId, code), expiresAt: new Date(now.getTime() + VERIFY_CODE_MINUTES * 60 * 1000) } }),
  ]);
  return sendEmail({
    to: user.email,
    subject: `${code} is your ${APP_NAME} confirmation code`,
    text: `Hi ${user.fullName},\n\nYour confirmation code for ${APP_NAME} is:\n\n${code}\n\nEnter it on the confirmation page (${appUrl("/verify-email")}) within ${VERIFY_CODE_MINUTES} minutes. If you did not create this account, you can ignore this email.`,
  });
}

export async function resendVerification(actor: Actor | null, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { emailVerifiedAt: true } });
  if (user?.emailVerifiedAt) fail("Your email address is already confirmed.");
  await enforceRateLimit(rateLimitKey("verify-resend", actor.id), RATE_LIMITS.verificationResend, now);
  await sendVerificationEmail(actor.id, now);
}

/**
 * What the confirmation page should show for a link, without changing anything.
 * Opening the link must not confirm the address by itself: mail scanners and link
 * previews fetch every URL in a message, which would confirm an address its owner
 * never saw. The page asks for a button press, which calls verifyEmailWithToken.
 */
export async function getEmailVerificationLinkState(token: string, now = new Date()): Promise<"ready" | "done" | "invalid"> {
  const found = await findUsableToken(token, "EMAIL_VERIFICATION", now);
  if (!found) return "invalid";
  if (found.usable) return found.record.user.emailVerifiedAt ? "done" : "ready";
  return found.record.usedAt && found.record.user.emailVerifiedAt ? "done" : "invalid";
}

/** Confirms the address the link was sent to. Following the same link twice still reports success. */
export async function verifyEmailWithToken(token: string, now = new Date()) {
  const found = await findUsableToken(token, "EMAIL_VERIFICATION", now);
  if (!found) return false;
  if (!found.usable) return Boolean(found.record.usedAt && found.record.user.emailVerifiedAt);
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: found.record.id }, data: { usedAt: now } }),
    prisma.user.update({ where: { id: found.record.userId }, data: { emailVerifiedAt: found.record.user.emailVerifiedAt ?? now } }),
    // The same inbox serves a linked candidate or employer account, so it is confirmed too.
    prisma.user.updateMany({ where: { id: { in: await accountIdsSharingPassword(found.record.user) }, emailVerifiedAt: null }, data: { emailVerifiedAt: now } }),
  ]);
  return true;
}

/**
 * Emails a password-reset link if the address belongs to an active account.
 * The caller always shows the same confirmation, and unknown or throttled addresses
 * are skipped silently, so the form does not reveal which emails are registered.
 */
export async function requestPasswordReset(emailInput: string, context: { ip?: string } = {}, now = new Date()) {
  const email = emailInput.trim().toLowerCase();
  if (!email || email.length > 254 || !email.includes("@")) fail("Please enter a valid email address.");
  if (context.ip) await enforceRateLimit(rateLimitKey("reset:ip", context.ip), RATE_LIMITS.passwordResetPerIp, now);
  const perEmail = await consumeRateLimit(rateLimitKey("reset:email", email), RATE_LIMITS.passwordResetPerEmail, now);
  if (!perEmail.allowed) return;

  // One link resets the password for every account on the address (they share it).
  const user = await prisma.user.findFirst({
    where: { email, status: { notIn: ["SUSPENDED", "BANNED"] } },
    orderBy: { lastSignInAt: { sort: "desc", nulls: "last" } },
    select: { id: true, fullName: true },
  });
  if (!user) return;
  const token = await issueToken(user.id, "PASSWORD_RESET", RESET_TTL_MS, now);
  await sendEmail({
    to: email,
    subject: `Reset your ${APP_NAME} password`,
    text: `Hi ${user.fullName},\n\nWe received a request to reset your password. Choose a new one here:\n\n${appUrl(`/reset-password?token=${token}`)}\n\nThis link works for 1 hour and can be used once. If you did not ask for this, you can ignore this email; your password has not changed.`,
  });
}

export async function isPasswordResetTokenValid(token: string, now = new Date()) {
  return Boolean((await findUsableToken(token, "PASSWORD_RESET", now))?.usable);
}

/**
 * Sets a new password from an emailed link. The link is single-use, every existing
 * session is signed out, and the sign-in lockout for the account is cleared. Using
 * the link also proves control of the inbox, so the email is marked verified.
 */
export async function resetPasswordWithToken(input: { token: string; newPassword: string }, now = new Date()) {
  const invalid = "This reset link is invalid or has expired. Please request a new one.";
  const found = await findUsableToken(input.token, "PASSWORD_RESET", now);
  if (!found?.usable) fail(invalid);
  const { record } = found;
  if (record.user.status === "SUSPENDED" || record.user.status === "BANNED") fail("This account has been suspended. Contact support for help.");
  validatePassword(input.newPassword, { email: record.user.email });
  const passwordHash = await hashPassword(input.newPassword);
  const sharing = await accountIdsSharingPassword(record.user);

  await prisma.$transaction(async (tx) => {
    // Claiming the token and changing the password happen together, so a link cannot be used twice.
    const claimed = await tx.authToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: now } });
    if (!claimed.count) fail(invalid);
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, sessionVersion: { increment: 1 }, emailVerifiedAt: record.user.emailVerifiedAt ?? now },
    });
    const linked = sharing.filter((id) => id !== record.userId);
    if (linked.length) {
      await tx.user.updateMany({ where: { id: { in: linked } }, data: { passwordHash, sessionVersion: { increment: 1 } } });
      await tx.user.updateMany({ where: { id: { in: linked }, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
    }
  });
  await resetRateLimit(rateLimitKey("login:account", record.user.email));
}

/** Removes links that can no longer be used. Called by the daily maintenance job. */
export async function purgeExpiredTokens(now = new Date()) {
  const result = await prisma.authToken.deleteMany({ where: { expiresAt: { lte: now } } });
  return result.count;
}

/**
 * Confirms the signed-in member's address with the six-digit code that was emailed to it.
 * Wrong guesses are limited per account, and a correct code works once.
 */
export async function verifyEmailWithCode(actor: Actor | null, codeInput: string, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const code = codeInput.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) fail("Enter the 6-digit code from the email.");
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { id: true, email: true, userType: true, emailVerifiedAt: true } });
  if (!user) fail("Please log in to continue.");
  if (user.emailVerifiedAt) return;
  await enforceRateLimit(rateLimitKey("verify-code", actor.id), RATE_LIMITS.verificationCode, now);
  const record = await prisma.authToken.findUnique({ where: { tokenHash: hashCode(actor.id, code) } });
  if (!record || record.userId !== actor.id || record.purpose !== "EMAIL_VERIFICATION" || record.usedAt || record.expiresAt <= now) {
    fail("That code is not correct or has expired. Check the latest email, or send a new code.");
  }
  await prisma.$transaction([
    prisma.authToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    prisma.user.updateMany({ where: { id: { in: await accountIdsSharingPassword(user) }, emailVerifiedAt: null }, data: { emailVerifiedAt: now } }),
  ]);
  await resetRateLimit(rateLimitKey("verify-code", actor.id));
}
