import { createHmac, timingSafeEqual } from "node:crypto";
import { APP_NAME, reconfirmDays } from "../constants";
import { prisma } from "../db";
import { appUrl, sendEmail } from "../email";
import { fail } from "../errors";
import { secretKey } from "../secrets";
import { addDays } from "../time";
import { createNotification } from "./inbox";
import type { Actor } from "./jobs";

/**
 * Profile freshness and completeness.
 *
 * `lastConfirmedAt` moves when the worker saves the profile or presses "still correct".
 * Signing in does not move it: being online says nothing about whether the profile is
 * still right. A stale profile is never hidden or deleted; it ranks below current ones
 * in the search and the worker is asked, once per stale period, to confirm it.
 */
export type FreshnessStatus = "RECENT" | "THIS_MONTH" | "CURRENT" | "NEEDS_CONFIRMATION" | "INACTIVE";

export const freshnessMeta: Record<FreshnessStatus, { label: string; tone: "green" | "blue" | "slate" | "amber" | "red" }> = {
  RECENT: { label: "Updated recently", tone: "green" },
  THIS_MONTH: { label: "Updated this month", tone: "green" },
  CURRENT: { label: "Up to date", tone: "blue" },
  NEEDS_CONFIRMATION: { label: "Needs confirmation", tone: "amber" },
  INACTIVE: { label: "Inactive", tone: "slate" },
};

/** Profiles not confirmed for three policy periods are shown as inactive. */
const INACTIVE_FACTOR = 3;

/** Profiles confirmed before this moment are stale. */
export function staleCutoff(now = new Date()) {
  return addDays(now, -reconfirmDays());
}

export function freshnessOf(lastConfirmedAt: Date, now = new Date()): FreshnessStatus {
  const days = (now.getTime() - lastConfirmedAt.getTime()) / 86_400_000;
  if (days <= 7) return "RECENT";
  if (days <= 30) return "THIS_MONTH";
  if (days <= reconfirmDays()) return "CURRENT";
  return days <= reconfirmDays() * INACTIVE_FACTOR ? "NEEDS_CONFIRMATION" : "INACTIVE";
}

type CompletenessInput = {
  headline: string | null;
  summary: string | null;
  skills: string[];
  experienceYears: number | null;
  workType: "DAILY_WAGE" | "SALARIED";
  availability: string | null;
  expectedDailyWage: number | null;
  expectedMonthlySalary: number | null;
  education: string | null;
  languages: string[];
  preferredCities: string[];
  preferredShifts: string[];
};

/** The parts of a complete profile and their weights. They add up to 100. */
export function completenessSteps(profile: CompletenessInput | null, extras: { hasPhone: boolean; hasCv: boolean; portfolioItems: number }) {
  const pay = profile ? (profile.workType === "SALARIED" ? profile.expectedMonthlySalary : profile.expectedDailyWage) : null;
  return [
    { key: "headline", label: "Trade or job title", weight: 12, done: Boolean(profile?.headline) },
    { key: "summary", label: "Description of your work", weight: 12, done: Boolean(profile?.summary) },
    { key: "skills", label: "At least three skills", weight: 12, done: (profile?.skills.length ?? 0) >= 3, half: (profile?.skills.length ?? 0) >= 1 },
    { key: "experience", label: "Years of experience", weight: 8, done: profile?.experienceYears != null },
    { key: "phone", label: "Mobile number", weight: 8, done: extras.hasPhone },
    { key: "availability", label: "Availability", weight: 10, done: Boolean(profile?.availability) },
    { key: "pay", label: profile?.workType === "SALARIED" ? "Expected monthly salary" : "Expected daily wage", weight: 8, done: pay != null },
    { key: "education", label: "Education", weight: 6, done: Boolean(profile?.education) },
    { key: "languages", label: "Languages", weight: 6, done: (profile?.languages.length ?? 0) > 0 },
    { key: "preferences", label: "Preferred shifts or work locations", weight: 5, done: Boolean(profile && (profile.preferredCities.length || profile.preferredShifts.length)) },
    { key: "cv", label: "CV", weight: 8, done: extras.hasCv },
    { key: "portfolio", label: "A portfolio item", weight: 5, done: extras.portfolioItems > 0 },
  ];
}

export function completenessScore(steps: ReturnType<typeof completenessSteps>) {
  return steps.reduce((sum, step) => sum + (step.done ? step.weight : step.half ? Math.floor(step.weight / 2) : 0), 0);
}

const COMPLETENESS_SELECT = {
  id: true, headline: true, summary: true, skills: true, experienceYears: true, workType: true, availability: true, expectedDailyWage: true,
  expectedMonthlySalary: true, education: true, languages: true, preferredCities: true, preferredShifts: true, completeness: true,
} as const;

/** The checklist behind a worker's completeness figure. */
export async function getCompleteness(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true, candidateCv: { select: { id: true } }, _count: { select: { candidateDocuments: true } }, candidateProfile: { select: COMPLETENESS_SELECT } },
  });
  const steps = completenessSteps(user?.candidateProfile ?? null, { hasPhone: Boolean(user?.phone), hasCv: Boolean(user?.candidateCv), portfolioItems: user?._count.candidateDocuments ?? 0 });
  return { steps, score: completenessScore(steps), profileId: user?.candidateProfile?.id ?? null, stored: user?.candidateProfile?.completeness ?? 0 };
}

/**
 * Recalculates the stored completeness after anything that feeds it changed (profile,
 * phone, CV, portfolio). Written with plain SQL so the profile's "updated" date, which
 * employers see, moves only when the worker edits the profile.
 */
export async function refreshCompleteness(userId: string) {
  const { score, profileId, stored } = await getCompleteness(userId);
  if (profileId && score !== stored) await prisma.$executeRaw`UPDATE "CandidateProfile" SET "completeness" = ${score} WHERE "id" = ${profileId}`;
  return score;
}

/** One click: "my profile is still correct". Keeps everything as it is and restarts the freshness clock. */
export async function confirmProfile(actor: Actor | null, now = new Date()) {
  if (actor?.userType !== "CANDIDATE") fail("Only worker accounts have a profile to confirm.");
  return confirmProfileOf(actor.id, now);
}

async function confirmProfileOf(userId: string, now: Date) {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId }, select: { id: true, lastConfirmedAt: true } });
  if (!profile) fail("Create your profile first.");
  const wasStale = profile.lastConfirmedAt < staleCutoff(now);
  const nowUtc = now.toISOString();
  if (wasStale) {
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "lastConfirmedAt" = ${nowUtc}::timestamp, "reactivatedAt" = ${nowUtc}::timestamp, "reconfirmReminderSentAt" = NULL WHERE "id" = ${profile.id}`;
  } else {
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "lastConfirmedAt" = ${nowUtc}::timestamp, "reconfirmReminderSentAt" = NULL WHERE "id" = ${profile.id}`;
  }
  return { profileId: profile.id, wasStale };
}

/** Records that a signed-in member used the site. At most one write an hour per member. */
export async function touchLastActive(user: { id: string; lastActiveAt: Date | null }, now = new Date()) {
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  if (user.lastActiveAt && user.lastActiveAt > hourAgo) return false;
  try {
    const updated = await prisma.user.updateMany({ where: { id: user.id, OR: [{ lastActiveAt: null }, { lastActiveAt: { lt: hourAgo } }] }, data: { lastActiveAt: now } });
    return updated.count > 0;
  } catch (error) {
    console.error("[activity] could not record last activity", error);
    return false;
  }
}

function signConfirm(profileId: string, sentAt: Date) {
  return createHmac("sha256", secretKey("SESSION_SECRET")).update(`profile-confirm:${profileId}:${sentAt.getTime()}`).digest("base64url");
}

/** The token in a reminder email. It is tied to that reminder, so it stops working once the profile is confirmed. */
export function profileConfirmToken(profileId: string, sentAt: Date) {
  return `${profileId}.${signConfirm(profileId, sentAt)}`;
}

async function readConfirmToken(token: string) {
  const [profileId, signature] = token.split(".");
  if (!profileId || !signature) return null;
  const profile = await prisma.candidateProfile.findUnique({ where: { id: profileId }, select: { userId: true, headline: true, reconfirmReminderSentAt: true, user: { select: { status: true } } } });
  if (!profile?.reconfirmReminderSentAt || profile.user.status !== "ACTIVE") return null;
  const expected = Buffer.from(signConfirm(profileId, profile.reconfirmReminderSentAt));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? profile : null;
}

/** Whether a reminder link is still usable, and the headline to show on the confirmation page. No side effects. */
export async function getConfirmTokenState(token: string) {
  const profile = await readConfirmToken(token);
  return profile ? { headline: profile.headline } : null;
}

/** Confirms the profile from a reminder email, without signing in. The link can do nothing else. */
export async function confirmProfileWithToken(token: string, now = new Date()) {
  const profile = await readConfirmToken(token);
  if (!profile) fail("This link has already been used or is no longer valid. Sign in and confirm your profile from your dashboard.");
  return confirmProfileOf(profile.userId, now);
}

/**
 * Asks workers whose visible profile has gone stale to confirm it: one in-app
 * notification and one email per stale period. Nothing is hidden or deleted. Set
 * WORKER_REMINDER_EMAILS=off to keep the reminder inside the app only.
 */
export async function sendReconfirmReminders(now = new Date()) {
  const due = await prisma.candidateProfile.findMany({
    where: { isPublic: true, reconfirmReminderSentAt: null, lastConfirmedAt: { lt: staleCutoff(now) }, user: { status: "ACTIVE", userType: "CANDIDATE", emailVerifiedAt: { not: null } } },
    orderBy: { lastConfirmedAt: "asc" },
    take: 500,
    select: { id: true, userId: true, user: { select: { fullName: true, email: true } } },
  });
  const emails = process.env.WORKER_REMINDER_EMAILS?.trim().toLowerCase() !== "off";
  const nowUtc = now.toISOString();
  let sent = 0;
  for (const profile of due) {
    // Claimed first, so two overlapping runs cannot both remind the same worker.
    const claimed = await prisma.$executeRaw`UPDATE "CandidateProfile" SET "reconfirmReminderSentAt" = ${nowUtc}::timestamp WHERE "id" = ${profile.id} AND "reconfirmReminderSentAt" IS NULL`;
    if (!claimed) continue;
    await createNotification(prisma, {
      userId: profile.userId,
      kind: "RECONFIRM",
      title: "Is your profile still correct?",
      body: `You have not updated your profile for ${reconfirmDays()} days. Confirm it with one click so employers keep seeing it near the top of their search.`,
      href: "/dashboard#freshness",
    });
    if (emails) {
      // The stored value has millisecond precision; the token must be signed with exactly what is stored.
      const stored = await prisma.candidateProfile.findUnique({ where: { id: profile.id }, select: { reconfirmReminderSentAt: true } });
      if (stored?.reconfirmReminderSentAt) {
        const link = appUrl(`/profile/confirm?token=${encodeURIComponent(profileConfirmToken(profile.id, stored.reconfirmReminderSentAt))}`);
        await sendEmail({
          to: profile.user.email,
          subject: `Is your ${APP_NAME} profile still correct?`,
          text: `Hi ${profile.user.fullName},\n\nEmployers search ${APP_NAME} for workers like you. Your profile has not been updated for ${reconfirmDays()} days, so it is now shown below profiles that were confirmed recently.\n\nIf your skills, city and availability are still right, confirm with one click:\n${link}\n\nIf something changed, sign in and update your profile:\n${appUrl("/profile")}\n\nYour profile and account stay as they are either way. We send this reminder once.`,
        });
      }
    }
    sent += 1;
  }
  return sent;
}
