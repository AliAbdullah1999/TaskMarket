import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "../lib/password";
import { RATE_LIMITS } from "../lib/rate-limit";
import { authenticate, registerUser } from "../lib/services/accounts";
import {
  cancelTwoFactorSetup,
  confirmTwoFactorSetup,
  disableTwoFactor,
  getTwoFactorState,
  startTwoFactorSetup,
  verifyTwoFactorSignIn,
} from "../lib/services/two-factor";
import { decryptTotpSecret, encryptTotpSecret, matchTotp, otpauthUri, recoveryCodes, totpCode, totpCounter } from "../lib/totp";
import { createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(resetDb);
after(() => prisma.$disconnect());

const base = {
  fullName: "Nadia Farooq",
  email: "nadia@example.com",
  phone: "03001234567",
  city: "Lahore",
  password: "correct-horse-7",
  userType: "EMPLOYER",
  businessName: "Farooq Traders",
  acceptTerms: true,
};

const at = (iso: string) => new Date(iso);
const T0 = at("2026-11-29T10:00:00Z");
const minutesLater = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

/** Registers a member and turns two-step sign-in on at T0. */
async function enrolled() {
  const user = await registerUser(base);
  await startTwoFactorSetup(user);
  const state = await getTwoFactorState(user.id);
  assert.equal(state.status, "pending");
  if (state.status !== "pending") throw new Error("unreachable");
  await confirmTwoFactorSetup(user, totpCode(state.secret, totpCounter(T0)), T0);
  return { user, secret: state.secret, codes: state.recoveryCodes };
}

describe("authenticator codes", () => {
  test("match the published RFC 6238 test vector", () => {
    // RFC 6238 appendix B: secret "12345678901234567890", time 59 s, SHA-1 -> 94287082 (8 digits).
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    assert.equal(totpCode(secret, 1), "287082");
    assert.equal(matchTotp(secret, "287082", at("1970-01-01T00:00:59Z")), 1);
  });

  test("allow one step of clock drift and refuse a code that was already used", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const counter = totpCounter(T0);
    assert.equal(matchTotp(secret, totpCode(secret, counter - 1), T0), counter - 1);
    assert.equal(matchTotp(secret, totpCode(secret, counter + 1), T0), counter + 1);
    assert.equal(matchTotp(secret, totpCode(secret, counter - 2), T0), null);
    assert.equal(matchTotp(secret, totpCode(secret, counter), T0, counter), null);
    assert.equal(matchTotp(secret, "12345", T0), null);
    assert.equal(matchTotp(secret, "abcdef", T0), null);
  });

  test("secrets are stored encrypted and the setup link names the account", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const stored = encryptTotpSecret(secret);
    assert.ok(!stored.includes(secret));
    assert.notEqual(stored, encryptTotpSecret(secret));
    assert.equal(decryptTotpSecret(stored), secret);
    assert.equal(decryptTotpSecret(stored.slice(0, -4) + "AAAA"), null);
    assert.match(otpauthUri(secret, "nadia@example.com"), /^otpauth:\/\/totp\/.*nadia%40example\.com\?secret=GEZDGNBV/);
    assert.equal(new Set(recoveryCodes(secret)).size, 10);
  });
});

describe("turning two-step sign-in on and off", () => {
  test("setup changes nothing until a correct code is confirmed", async () => {
    const user = await registerUser(base);
    assert.equal((await getTwoFactorState(user.id)).status, "off");
    await startTwoFactorSetup(user);
    const state = await getTwoFactorState(user.id);
    assert.equal(state.status, "pending");
    assert.equal((await authenticate(base.email, base.password)).twoFactor, false);
    await rejectsWith(confirmTwoFactorSetup(user, "000000", T0), /not correct/);
    assert.equal((await authenticate(base.email, base.password)).twoFactor, false);
    await cancelTwoFactorSetup(user);
    assert.equal((await getTwoFactorState(user.id)).status, "off");
    await rejectsWith(confirmTwoFactorSetup(user, "000000", T0), /Start the setup again/);
  });

  test("once on, the password alone is flagged as not enough, and the secret is not readable in the database", async () => {
    const { user, secret } = await enrolled();
    assert.equal((await authenticate(base.email, base.password)).twoFactor, true);
    const state = await getTwoFactorState(user.id);
    assert.equal(state.status, "on");
    assert.equal(state.status === "on" && state.recoveryCodesLeft, 10);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.ok(row.totpSecret && !row.totpSecret.includes(secret));
    for (const code of recoveryCodes(secret)) assert.ok(!JSON.stringify(row.totpRecoveryHashes).includes(code));
    await rejectsWith(startTwoFactorSetup(user), /already turned on/);
  });

  test("turning it off needs the password", async () => {
    const { user } = await enrolled();
    await rejectsWith(disableTwoFactor(user, { password: "wrong-pass-1" }), /password is incorrect/);
    assert.equal((await getTwoFactorState(user.id)).status, "on");
    await disableTwoFactor(user, { password: base.password });
    assert.equal((await getTwoFactorState(user.id)).status, "off");
    assert.equal((await authenticate(base.email, base.password)).twoFactor, false);
    await rejectsWith(disableTwoFactor(null, { password: "x" }), /log in/);
  });

  test("administrators cannot turn it off while it is required", async () => {
    const admin = await createUser("ADMIN");
    process.env.REQUIRE_ADMIN_TWO_FACTOR = "true";
    try {
      await rejectsWith(disableTwoFactor(admin, { password: "x" }), /required for administrator accounts/);
    } finally {
      delete process.env.REQUIRE_ADMIN_TWO_FACTOR;
    }
  });
});

describe("second step of sign-in", () => {
  test("accepts the current code once and refuses it a second time", async () => {
    const { user, secret } = await enrolled();
    const later = minutesLater(5);
    const code = totpCode(secret, totpCounter(later));
    const result = await verifyTwoFactorSignIn(user.id, code, later);
    assert.equal(result.id, user.id);
    assert.equal(result.usedRecoveryCode, false);
    await rejectsWith(verifyTwoFactorSignIn(user.id, code, later), /not correct/);
  });

  test("the code used to finish setup cannot be reused to sign in", async () => {
    const { user, secret } = await enrolled();
    await rejectsWith(verifyTwoFactorSignIn(user.id, totpCode(secret, totpCounter(T0)), T0), /not correct/);
  });

  test("two parallel requests with the same code produce one sign-in", async () => {
    const { user, secret } = await enrolled();
    const later = minutesLater(5);
    const code = totpCode(secret, totpCounter(later));
    const results = await Promise.allSettled([verifyTwoFactorSignIn(user.id, code, later), verifyTwoFactorSignIn(user.id, code, later)]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  });

  test("a recovery code works exactly once", async () => {
    const { user, codes } = await enrolled();
    const result = await verifyTwoFactorSignIn(user.id, codes[0].toLowerCase(), minutesLater(5));
    assert.equal(result.usedRecoveryCode, true);
    await rejectsWith(verifyTwoFactorSignIn(user.id, codes[0], minutesLater(6)), /not correct/);
    const state = await getTwoFactorState(user.id);
    assert.equal(state.status === "on" && state.recoveryCodesLeft, 9);
    await verifyTwoFactorSignIn(user.id, codes[1].replace(/-/g, " "), minutesLater(7));
  });

  test("five wrong codes lock the step, even for the right code", async () => {
    const { user, secret } = await enrolled();
    const later = minutesLater(5);
    for (let i = 0; i < RATE_LIMITS.twoFactorCode.limit; i += 1) await rejectsWith(verifyTwoFactorSignIn(user.id, "000000", later), /not correct/);
    await rejectsWith(verifyTwoFactorSignIn(user.id, totpCode(secret, totpCounter(later)), later), /Too many attempts/);
  });

  test("a burst of parallel guesses gets no more attempts than the limit", async () => {
    const { user } = await enrolled();
    const later = minutesLater(5);
    const guesses = Array.from({ length: 20 }, (_, i) => verifyTwoFactorSignIn(user.id, String(100000 + i), later));
    const messages = (await Promise.allSettled(guesses)).map((result) => (result.status === "rejected" ? String(result.reason?.message) : "ok"));
    assert.equal(messages.filter((message) => /not correct/.test(message)).length, RATE_LIMITS.twoFactorCode.limit);
    assert.equal(messages.filter((message) => /Too many attempts/.test(message)).length, 20 - RATE_LIMITS.twoFactorCode.limit);
  });

  test("codes are refused for accounts without two-step sign-in and for suspended accounts", async () => {
    const plain = await createUser("CANDIDATE");
    await rejectsWith(verifyTwoFactorSignIn(plain.id, "123456", T0), /not correct/);
    await rejectsWith(verifyTwoFactorSignIn(plain.id, "ABCD-EFGH-IJKL", T0), /not correct/);
    const { user, secret } = await enrolled();
    await prisma.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
    const later = minutesLater(5);
    await rejectsWith(verifyTwoFactorSignIn(user.id, totpCode(secret, totpCounter(later)), later), /suspended/);
  });
});

describe("password hashing", () => {
  test("new hashes record their work factor and verify", async () => {
    const hash = await hashPassword("correct-horse-7");
    assert.match(hash, /^scrypt\$32768\$8\$3\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.equal(await verifyPassword("correct-horse-7", hash), true);
    assert.equal(await verifyPassword("correct-horse-8", hash), false);
    assert.equal(passwordNeedsRehash(hash), false);
    assert.equal(await verifyPassword("x", "scrypt$1$8$1$00$00"), false);
    assert.equal(await verifyPassword("x", "not-a-hash"), false);
  });

  test("a hash made with the old settings still signs in and is upgraded", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto");
    const user = await registerUser(base);
    const salt = randomBytes(16);
    const legacy = `scrypt$${salt.toString("hex")}$${scryptSync(base.password, salt, 64).toString("hex")}`;
    assert.equal(passwordNeedsRehash(legacy), true);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: legacy } });
    await rejectsWith(authenticate(base.email, "wrong-pass-1"), /Incorrect/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash, legacy);
    await authenticate(base.email, base.password);
    const upgraded = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash;
    assert.match(upgraded, /^scrypt\$32768\$8\$3\$/);
    assert.equal(await verifyPassword(base.password, upgraded), true);
    await authenticate(base.email, base.password);
  });
});
