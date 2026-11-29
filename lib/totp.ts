import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { APP_NAME } from "./constants";
import { secretKey } from "./secrets";

/**
 * Time-based one-time passwords (RFC 6238) as used by Google Authenticator, Microsoft
 * Authenticator, Authy, 1Password and similar apps: SHA-1, 6 digits, 30-second steps.
 * Those are the only settings every authenticator app supports.
 */
const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const RECOVERY_CODE_COUNT = 10;

function base32Encode(bytes: Buffer) {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i < bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}

function base32Decode(value: string) {
  let bits = "";
  for (const char of value.replace(/[\s=-]/g, "").toUpperCase()) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 value.");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** A new 160-bit secret, base32-encoded as authenticator apps expect. */
export function generateTotpSecret() {
  return base32Encode(randomBytes(20));
}

export function totpCounter(now = new Date()) {
  return Math.floor(now.getTime() / 1000 / STEP_SECONDS);
}

export function totpCode(secret: string, counter: number) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 10 ** DIGITS).padStart(DIGITS, "0");
}

/**
 * Returns the time step a code belongs to, or null when it is wrong. One step either
 * side of the current one is accepted to allow for clock drift. A step at or before
 * `lastCounter` is refused, so a code that was already used cannot be replayed.
 */
export function matchTotp(secret: string, code: string, now = new Date(), lastCounter: number | null = null) {
  const given = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return null;
  const current = totpCounter(now);
  let matched: number | null = null;
  for (const counter of [current - 1, current, current + 1]) {
    // Every candidate is compared, so timing does not reveal which step matched.
    const equal = timingSafeEqual(Buffer.from(totpCode(secret, counter)), Buffer.from(given));
    if (equal && (lastCounter === null || counter > lastCounter)) matched = counter;
  }
  return matched;
}

/** The link encoded in the QR code that authenticator apps scan. */
export function otpauthUri(secret: string, accountEmail: string) {
  const label = encodeURIComponent(`${APP_NAME}:${accountEmail}`);
  const query = new URLSearchParams({ secret, issuer: APP_NAME, algorithm: "SHA1", digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/**
 * Ten single-use recovery codes, derived from the secret so they can be shown during
 * setup without being stored in readable form. Only hashes of the unused ones are kept.
 */
export function recoveryCodes(secret: string) {
  const key = base32Decode(secret);
  return Array.from({ length: RECOVERY_CODE_COUNT }, (_, index) => {
    const raw = base32Encode(createHmac("sha256", key).update(`recovery-code:${index}`).digest()).slice(0, 12);
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  });
}

export function normalizeRecoveryCode(code: string) {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

export function hashRecoveryCode(code: string) {
  return createHash("sha256").update(`recovery:${normalizeRecoveryCode(code)}`).digest("hex");
}

/**
 * Secrets are encrypted before they are stored (AES-256-GCM), so a copy of the database
 * alone cannot produce sign-in codes. The key comes from TWO_FACTOR_SECRET when it is
 * set, otherwise from SESSION_SECRET.
 */
function encryptionKey() {
  const dedicated = process.env.TWO_FACTOR_SECRET;
  const base = dedicated ? createHash("sha256").update(dedicated).digest() : secretKey("SESSION_SECRET");
  return createHmac("sha256", base).update("two-step-sign-in:v1").digest();
}

export function encryptTotpSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Returns null when the value cannot be decrypted (for example after the key changed). */
export function decryptTotpSecret(stored: string) {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
