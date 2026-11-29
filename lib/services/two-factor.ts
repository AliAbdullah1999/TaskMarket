import { prisma } from "../db";
import { fail } from "../errors";
import { verifyPassword } from "../password";
import { RATE_LIMITS, consumeRateLimit, enforceRateLimit, rateLimitKey, resetRateLimit, tooManyAttempts } from "../rate-limit";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashRecoveryCode,
  matchTotp,
  normalizeRecoveryCode,
  otpauthUri,
  recoveryCodes,
} from "../totp";
import { adminTwoFactorRequired } from "../two-factor-policy";
import type { Actor } from "./jobs";

/**
 * Two-step sign-in: after the password, the member enters a 6-digit code from an
 * authenticator app. It is optional for every account and can be made mandatory for
 * administrators with REQUIRE_ADMIN_TWO_FACTOR=true.
 */
export type TwoFactorState =
  | { status: "off" }
  /** Setup was started; the secret and codes are shown until the member confirms a code. */
  | { status: "pending"; secret: string; uri: string; recoveryCodes: string[] }
  | { status: "on"; enabledAt: Date; recoveryCodesLeft: number };

export async function getTwoFactorState(userId: string): Promise<TwoFactorState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, totpSecret: true, totpEnabledAt: true, totpRecoveryHashes: true },
  });
  if (!user?.totpSecret) return { status: "off" };
  if (user.totpEnabledAt) return { status: "on", enabledAt: user.totpEnabledAt, recoveryCodesLeft: user.totpRecoveryHashes.length };
  const secret = decryptTotpSecret(user.totpSecret);
  if (!secret) return { status: "off" };
  return { status: "pending", secret, uri: otpauthUri(secret, user.email), recoveryCodes: recoveryCodes(secret) };
}

/** Creates a new secret for the member to add to their authenticator app. Nothing is enforced yet. */
export async function startTwoFactorSetup(actor: Actor | null) {
  if (!actor) fail("Please log in to continue.");
  const updated = await prisma.user.updateMany({
    where: { id: actor.id, totpEnabledAt: null },
    data: { totpSecret: encryptTotpSecret(generateTotpSecret()), totpLastCounter: null, totpRecoveryHashes: [] },
  });
  if (!updated.count) fail("Two-step sign-in is already turned on.");
}

export async function cancelTwoFactorSetup(actor: Actor | null) {
  if (!actor) fail("Please log in to continue.");
  await prisma.user.updateMany({ where: { id: actor.id, totpEnabledAt: null }, data: { totpSecret: null } });
}

/** Turns two-step sign-in on once the member proves their app produces the right code. */
export async function confirmTwoFactorSetup(actor: Actor | null, code: string, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  await enforceRateLimit(rateLimitKey("two-factor-setup", actor.id), RATE_LIMITS.twoFactorCode, now);
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { totpSecret: true, totpEnabledAt: true } });
  if (user?.totpEnabledAt) fail("Two-step sign-in is already turned on.");
  const secret = user?.totpSecret ? decryptTotpSecret(user.totpSecret) : null;
  if (!secret) fail("Start the setup again to get a new QR code.");
  const counter = matchTotp(secret, code, now);
  if (counter === null) fail("That code is not correct. Enter the current 6-digit code from your authenticator app.");
  const updated = await prisma.user.updateMany({
    where: { id: actor.id, totpEnabledAt: null },
    data: { totpEnabledAt: now, totpLastCounter: counter, totpRecoveryHashes: recoveryCodes(secret).map(hashRecoveryCode) },
  });
  if (!updated.count) fail("Two-step sign-in is already turned on.");
  await resetRateLimit(rateLimitKey("two-factor-setup", actor.id));
}

/** Turns two-step sign-in off. Needs the password, so a borrowed session cannot remove it. */
export async function disableTwoFactor(actor: Actor | null, input: { password: string }) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType === "ADMIN" && adminTwoFactorRequired()) fail("Two-step sign-in is required for administrator accounts and cannot be turned off.");
  await enforceRateLimit(rateLimitKey("two-factor-disable", actor.id), RATE_LIMITS.passwordChange);
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { passwordHash: true, totpEnabledAt: true } });
  if (!user?.totpEnabledAt) fail("Two-step sign-in is not turned on.");
  if (!(await verifyPassword(input.password, user.passwordHash))) fail("Your password is incorrect.");
  await prisma.user.update({
    where: { id: actor.id },
    data: { totpSecret: null, totpEnabledAt: null, totpLastCounter: null, totpRecoveryHashes: [] },
  });
}

/**
 * The second step of sign-in. Accepts the current authenticator code or one unused
 * recovery code. Attempts are counted atomically before the code is checked, so six
 * digits cannot be brute-forced: five wrong codes lock the step for 15 minutes.
 */
export async function verifyTwoFactorSignIn(userId: string, codeInput: string, now = new Date()) {
  const wrong = "That code is not correct. Enter the current code from your authenticator app, or a recovery code.";
  const code = codeInput.trim();
  if (!code || code.length > 40) fail(wrong);
  const key = rateLimitKey("two-factor-sign-in", userId);
  const attempt = await consumeRateLimit(key, RATE_LIMITS.twoFactorCode, now);
  if (!attempt.allowed) tooManyAttempts(attempt.retryAfterSeconds);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true, sessionVersion: true, totpSecret: true, totpEnabledAt: true, totpLastCounter: true, totpRecoveryHashes: true },
  });
  if (!user || user.status === "SUSPENDED" || user.status === "BANNED") fail("This account has been suspended. Contact support for help.");
  const secret = user.totpEnabledAt && user.totpSecret ? decryptTotpSecret(user.totpSecret) : null;

  let accepted = false;
  let usedRecoveryCode = false;
  if (/^\d{6}$/.test(code.replace(/\s/g, ""))) {
    const counter = secret ? matchTotp(secret, code, now, user.totpLastCounter) : null;
    if (counter !== null) {
      // Only one request can move the counter forward, so the same code cannot be accepted twice.
      const claimed = await prisma.user.updateMany({
        where: { id: user.id, OR: [{ totpLastCounter: null }, { totpLastCounter: { lt: counter } }] },
        data: { totpLastCounter: counter },
      });
      accepted = claimed.count === 1;
    }
  } else if (user.totpEnabledAt && normalizeRecoveryCode(code).length === 12) {
    const hash = hashRecoveryCode(code);
    if (user.totpRecoveryHashes.includes(hash)) {
      // Removing the code is conditional on it still being there, so it works exactly once.
      const claimed = await prisma.user.updateMany({
        where: { id: user.id, totpRecoveryHashes: { has: hash } },
        data: { totpRecoveryHashes: user.totpRecoveryHashes.filter((item) => item !== hash) },
      });
      accepted = usedRecoveryCode = claimed.count === 1;
    }
  }
  if (!accepted) fail(wrong);
  await resetRateLimit(key);
  return { id: user.id, sessionVersion: user.sessionVersion, usedRecoveryCode };
}

