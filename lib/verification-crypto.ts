import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { secretKey } from "./secrets";

/**
 * CNIC numbers are encrypted before they are stored (AES-256-GCM), and compared across
 * accounts through a keyed hash, so a copy of the database alone reveals neither the
 * numbers nor which accounts share one. The key comes from VERIFICATION_SECRET when it
 * is set, otherwise from SESSION_SECRET.
 */
function baseKey() {
  const dedicated = process.env.VERIFICATION_SECRET;
  return dedicated ? createHash("sha256").update(dedicated).digest() : secretKey("SESSION_SECRET");
}

const encryptionKey = () => createHmac("sha256", baseKey()).update("verification-cnic:v1").digest();

/** Thirteen digits, or null when the input is not a CNIC number. Dashes and spaces are ignored. */
export function normalizeCnic(value: string) {
  const digits = value.replace(/[\s-]/g, "");
  return /^\d{13}$/.test(digits) ? digits : null;
}

export function encryptCnic(cnic: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(cnic, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Null when the value cannot be decrypted, for example after the key changed. */
export function decryptCnic(stored: string | null) {
  const [version, iv, tag, data] = (stored ?? "").split(".");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function hashCnic(cnic: string) {
  return createHmac("sha256", baseKey()).update(`verification-cnic-hash:v1:${cnic}`).digest("hex");
}

/** "•••••-•••••••-4" style: only the last four digits, for showing the owner what they submitted. */
export function maskCnic(cnic: string | null) {
  return cnic ? `ending ${cnic.slice(-4)}` : null;
}

export function formatCnic(cnic: string) {
  return `${cnic.slice(0, 5)}-${cnic.slice(5, 12)}-${cnic.slice(12)}`;
}
