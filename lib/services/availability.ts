import type { Availability, Prisma } from "@prisma/client";
import { AVAILABILITY_DEFAULT_DAYS, AVAILABILITY_MAX_DAYS, AVAILABILITY_OPTIONS, AVAILABLE_SOON } from "../constants";
import { prisma } from "../db";
import { fail } from "../errors";
import { PKT_OFFSET_MS, addDays } from "../time";
import { refreshCompleteness } from "./freshness";
import type { Actor } from "./jobs";

/**
 * A worker's availability. It is a statement with a shelf life: after
 * `availabilityExpiresAt` it no longer counts anywhere (search filters, sort order,
 * what employers are shown) until the worker states it again.
 */
export type AvailabilityInput = {
  availability: string;
  /** For AVAILABLE_FROM_DATE: a date as YYYY-MM-DD, read as Pakistan time. */
  availableFrom: string;
  /** How many days the statement stays valid. Empty means the default. */
  validDays: number | null;
  urgentAvailable: boolean;
};

/** Midnight Pakistan time on the given calendar date, or null when it is not a real date. */
export function parsePktDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return new Date(utc - PKT_OFFSET_MS);
}

export function toPktDateInput(date: Date) {
  return new Date(date.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 10);
}

export async function setAvailability(actor: Actor | null, input: AvailabilityInput, now = new Date()) {
  if (actor?.userType !== "CANDIDATE") fail("Only worker accounts can set availability.");
  const availability = AVAILABILITY_OPTIONS.find((item) => item === input.availability);
  if (!availability) fail("Choose your availability.");
  let availableFrom: Date | null = null;
  if (availability === "AVAILABLE_FROM_DATE") {
    availableFrom = parsePktDate(input.availableFrom);
    if (!availableFrom) fail("Enter the date you are available from.");
    if (availableFrom < addDays(now, -1)) fail("The date you are available from cannot be in the past.");
    if (availableFrom > addDays(now, 365)) fail("The date you are available from must be within the next year.");
  }
  const validDays = input.validDays ?? AVAILABILITY_DEFAULT_DAYS;
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > AVAILABILITY_MAX_DAYS) fail(`Choose how long this stays valid: between 1 and ${AVAILABILITY_MAX_DAYS} days.`);
  // "Available from 20 March" must stay on the profile at least until that day has come.
  const expiresAt = availableFrom && availableFrom > now ? addDays(availableFrom, validDays) : addDays(now, validDays);
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { id: true } });
  if (!profile) fail("Create your profile first.");
  // Stating availability also confirms the profile is in use, but it is not an edit of the
  // profile, so "updatedAt" is left alone (plain SQL).
  const nowUtc = now.toISOString();
  const fromUtc = availableFrom ? availableFrom.toISOString() : null;
  await prisma.$executeRaw`
    UPDATE "CandidateProfile" SET
      "availability" = ${availability}::"Availability",
      "availableFrom" = ${fromUtc}::timestamp,
      "availabilityExpiresAt" = ${expiresAt.toISOString()}::timestamp,
      "availabilityUpdatedAt" = ${nowUtc}::timestamp,
      "urgentAvailable" = ${input.urgentAvailable}
    WHERE "id" = ${profile.id}`;
  await refreshCompleteness(actor.id);
  return { profileId: profile.id, availability, availableFrom, expiresAt };
}

type Stated = { availability: Availability | null; availableFrom: Date | null; availabilityExpiresAt: Date | null };

/**
 * What the statement means right now: null once it has expired, and a "from a date"
 * whose date has passed reads as available now.
 */
export function effectiveAvailability(profile: Stated, now = new Date()): Availability | null {
  if (!profile.availability) return null;
  if (profile.availabilityExpiresAt && profile.availabilityExpiresAt <= now) return null;
  if (profile.availability === "AVAILABLE_FROM_DATE" && profile.availableFrom && profile.availableFrom <= now) return "AVAILABLE_NOW";
  return profile.availability;
}

const notExpired = (now: Date): Prisma.CandidateProfileWhereInput => ({ OR: [{ availabilityExpiresAt: null }, { availabilityExpiresAt: { gt: now } }] });

/** Search condition for one availability state, with the same meaning as effectiveAvailability. */
export function availabilityWhere(wanted: string, now = new Date()): Prisma.CandidateProfileWhereInput | null {
  const fromDatePassed: Prisma.CandidateProfileWhereInput = { availability: "AVAILABLE_FROM_DATE", availableFrom: { lte: now } };
  if (wanted === "SOON") {
    return { AND: [notExpired(now), { OR: [{ availability: { in: [...AVAILABLE_SOON] } }, fromDatePassed] }] };
  }
  const state = AVAILABILITY_OPTIONS.find((item) => item === wanted);
  if (!state) return null;
  if (state === "AVAILABLE_NOW") return { AND: [notExpired(now), { OR: [{ availability: "AVAILABLE_NOW" }, fromDatePassed] }] };
  if (state === "AVAILABLE_FROM_DATE") return { AND: [notExpired(now), { availability: state, availableFrom: { gt: now } }] };
  return { AND: [notExpired(now), { availability: state }] };
}

/**
 * Clears statements whose time has run out, so the "availability" sort order (a plain
 * column sort) does not rank expired statements. Filters and pages already ignore them
 * by date; this only tidies the stored value. Run by the daily maintenance job.
 */
export async function expireAvailability(now = new Date()) {
  const nowUtc = now.toISOString();
  const expired = await prisma.$executeRaw`
    UPDATE "CandidateProfile" SET "availability" = NULL, "availableFrom" = NULL, "availabilityExpiresAt" = NULL
    WHERE "availabilityExpiresAt" IS NOT NULL AND "availabilityExpiresAt" <= ${nowUtc}::timestamp`;
  const started = await prisma.$executeRaw`
    UPDATE "CandidateProfile" SET "availability" = 'AVAILABLE_NOW'::"Availability", "availableFrom" = NULL
    WHERE "availability" = 'AVAILABLE_FROM_DATE'::"Availability" AND "availableFrom" <= ${nowUtc}::timestamp`;
  return { expired, started };
}
