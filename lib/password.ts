import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const KEY_LENGTH = 64;

/**
 * Work factor for new hashes: scrypt N=2^15, r=8, p=3. This is one of the equivalent
 * settings in the OWASP Password Storage Cheat Sheet (alongside N=2^17, p=1) and needs
 * about 32 MB per hash, which fits a serverless function. Each hash records its own
 * parameters, so the cost can be raised later and old hashes still verify; they are
 * upgraded the next time their owner signs in (see `passwordNeedsRehash`).
 */
const CURRENT = { N: 32768, r: 8, p: 3 } as const;
/** Hashes written before parameters were recorded used Node's defaults. */
const LEGACY = { N: 16384, r: 8, p: 1 } as const;

type Params = { N: number; r: number; p: number };

function derive(password: string, salt: Buffer, keyLength: number, params: Params) {
  // scrypt needs roughly 128 * N * r bytes; allow that plus headroom.
  const options: ScryptOptions = { ...params, maxmem: 256 * params.N * params.r };
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Parses `scrypt$N$r$p$salt$hash`, or the older `scrypt$salt$hash`. */
function parse(stored: string) {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt") return null;
  if (parts.length === 3) return parts[1] && parts[2] ? { params: LEGACY, saltHex: parts[1], hashHex: parts[2] } : null;
  if (parts.length !== 6 || !parts[4] || !parts[5]) return null;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  // Only sane, bounded parameters are accepted, so a corrupted row cannot demand unbounded memory.
  const valid = Number.isInteger(N) && N >= 16384 && N <= 1048576 && (N & (N - 1)) === 0 && Number.isInteger(r) && r >= 8 && r <= 16 && Number.isInteger(p) && p >= 1 && p <= 16;
  return valid ? { params: { N, r, p }, saltHex: parts[4], hashHex: parts[5] } : null;
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = await derive(password, salt, KEY_LENGTH, CURRENT);
  return `scrypt$${CURRENT.N}$${CURRENT.r}$${CURRENT.p}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const parsed = parse(stored);
  if (!parsed) return false;
  const expected = Buffer.from(parsed.hashHex, "hex");
  if (expected.length < 16) return false;
  const derived = await derive(password, Buffer.from(parsed.saltHex, "hex"), expected.length, parsed.params);
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

/** True when a stored hash was made with weaker settings than the current ones. */
export function passwordNeedsRehash(stored: string) {
  const parsed = parse(stored);
  return !parsed || parsed.params.N < CURRENT.N || parsed.params.r < CURRENT.r || parsed.params.N * parsed.params.p < CURRENT.N * CURRENT.p;
}
