import type { HireType } from "@prisma/client";
import { prisma } from "../db";
import { appUrl } from "../email";
import { assertEmailVerified, getEmployerAccess } from "../entitlements";
import { fail } from "../errors";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { type PaymentGateway, safepay, safepayConfigured } from "../safepay";
import { serializable } from "../transactions";
import { SEARCHABLE_CANDIDATE_WHERE } from "./candidates";
import type { Actor } from "./jobs";
import { logAdminAction, requireAdmin } from "./memberships";

/**
 * Contact unlocks. An employer sees a worker's technical profile with their plan; the
 * worker's name, phone number, email and CV appear only after the employer pays the
 * service fee for that worker. The fee depends on the worker's category (daily-wage or
 * salaried) and on the employer's plan; the employer never chooses it. What the two of
 * them agree afterwards, including wages, happens outside the platform.
 *
 * The salaried fee is per hiring. If the worker does not work out, the employer may
 * replace them with another salaried worker twice without paying again, giving a reason
 * each time. A further worker is a new hiring and is charged in full.
 */
export const HIRE_TYPES = ["DAILY_WAGE", "SALARIED"] as const;

export const hireTypeLabels: Record<HireType, { name: string; detail: string; worker: string }> = {
  DAILY_WAGE: { name: "Daily-wage task", detail: "Short task-based work paid by the day", worker: "Daily-wage worker" },
  SALARIED: { name: "Salaried job", detail: "Regular or long-term employment", worker: "Salaried worker" },
};

/** Free replacements allowed for one paid salaried hiring. */
export const MAX_REPLACEMENTS = 2;

const REFERENCE_PATTERN = /^[\w .:/#-]{3,100}$/;

/**
 * Checks the employer may unlock, and finds the worker behind a profile that is still
 * searchable. The fee comes from the worker's category and the employer's plan.
 */
async function unlockTarget(actor: Actor | null, profileId: string, now: Date) {
  if (actor?.userType !== "EMPLOYER") fail("Employer access required.");
  await assertEmailVerified(prisma, actor.id, "unlocking contact details");
  const access = await getEmployerAccess(prisma, actor.id, now);
  if (!access) fail("An active plan is needed to unlock contact details.");
  const profile = await prisma.candidateProfile.findFirst({ where: { AND: [{ id: profileId }, SEARCHABLE_CANDIDATE_WHERE] }, select: { userId: true, workType: true } });
  if (!profile) fail("This worker's profile is no longer available.");
  if (!access.workTypes.includes(profile.workType)) fail("Your plan covers daily-wage workers only. Move to Pro or Business to unlock salaried workers.");
  return { employerId: actor.id, candidateId: profile.userId, hireType: profile.workType, amount: access.fees[profile.workType] };
}

type UnlockTarget = Awaited<ReturnType<typeof unlockTarget>>;

/** Creates the unlock record, or reuses one that was rejected or never paid. Never touches a paid one. */
async function openUnlock(target: UnlockTarget, data: { viaTransfer: boolean; requestedReference: string | null }) {
  const { employerId, candidateId, hireType, amount } = target;
  return serializable(async (tx) => {
    const existing = await tx.contactUnlock.findUnique({ where: { employerId_candidateId: { employerId, candidateId } } });
    if (existing?.status === "UNLOCKED") fail("You have already unlocked this worker's contact details.");
    if (existing?.status === "PENDING" && existing.viaTransfer && data.viaTransfer) fail("Your payment for this worker is already waiting for confirmation.");
    const fresh = { ...data, hireType, amount, status: "PENDING" as const, reviewNote: null, reviewedById: null, paymentReference: null, replacesId: null, replacementReason: null };
    return existing
      ? tx.contactUnlock.update({ where: { id: existing.id }, data: fresh, select: { id: true, amount: true } })
      : tx.contactUnlock.create({ data: { employerId, candidateId, ...fresh }, select: { id: true, amount: true } });
  }, "This unlock changed at the same time. Refresh the page and try again.");
}

/** Pays the service fee by card. The contact details appear only after the gateway confirms the payment. */
export async function startUnlockCheckout(actor: Actor | null, input: { profileId: string }, now = new Date(), gateway: PaymentGateway = safepay) {
  const target = await unlockTarget(actor, input.profileId, now);
  if (gateway === safepay && !safepayConfigured()) fail("Online payment is not available. Please pay by transfer instead.");
  await enforceRateLimit(rateLimitKey("checkout", target.employerId), RATE_LIMITS.checkoutStart);

  const unlock = await openUnlock(target, { viaTransfer: false, requestedReference: null });
  const payment = await prisma.payment.create({ data: { userId: target.employerId, unlockId: unlock.id, amount: unlock.amount, provider: "SAFEPAY" }, select: { id: true } });
  try {
    const checkout = await gateway.createCheckout({
      amount: unlock.amount,
      orderId: payment.id,
      redirectUrl: appUrl(`/contacts/return?payment=${payment.id}`),
      cancelUrl: appUrl("/contacts?payment=cancelled"),
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { providerRef: checkout.reference } });
    return { paymentId: payment.id, unlockId: unlock.id, url: checkout.url };
  } catch (error) {
    console.error("[unlocks] could not start checkout", error instanceof Error ? error.message : error);
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } }).catch(() => undefined);
    fail("We could not reach the payment provider. Nothing was charged. Please try again in a moment.");
  }
}

/** Pays the service fee by bank transfer or mobile wallet. An administrator confirms it before anything is shown. */
export async function requestUnlockByTransfer(actor: Actor | null, input: { profileId: string; reference: string }, now = new Date()) {
  const reference = input.reference.trim();
  if (reference && !REFERENCE_PATTERN.test(reference)) fail("Payment reference must be 3–100 characters (letters, numbers, spaces and . : / # -).");
  const target = await unlockTarget(actor, input.profileId, now);
  await enforceRateLimit(rateLimitKey("unlock-request", target.employerId), RATE_LIMITS.unlockRequest, now);
  return openUnlock(target, { viaTransfer: true, requestedReference: reference || null });
}

/** A paid salaried hiring that replacements can be drawn from. */
const HIRING_WHERE = { status: "UNLOCKED", hireType: "SALARIED", replacesId: null, amount: { gt: 0 } } as const;

/** The employer's paid salaried hirings that still have a free replacement left. */
export async function listReplaceableHirings(actor: Actor | null) {
  if (actor?.userType !== "EMPLOYER") return [];
  const rows = await prisma.contactUnlock.findMany({
    where: { employerId: actor.id, ...HIRING_WHERE },
    orderBy: [{ unlockedAt: "desc" }, { id: "asc" }],
    take: 100,
    select: { id: true, unlockedAt: true, candidate: { select: { fullName: true } }, _count: { select: { replacements: true } } },
  });
  return rows
    .map((row) => ({ id: row.id, unlockedAt: row.unlockedAt, workerName: row.candidate.fullName, used: row._count.replacements, left: Math.max(0, MAX_REPLACEMENTS - row._count.replacements) }))
    .filter((row) => row.left > 0);
}

/**
 * Replaces the worker of a paid salaried hiring with another salaried worker at no
 * charge. Two replacements per hiring; the employer must say why. The new worker's
 * contact details are shown at once.
 */
export async function replaceWorker(actor: Actor | null, input: { profileId: string; hiringId: string; reason: string }, now = new Date()) {
  const reason = input.reason.trim();
  const target = await unlockTarget(actor, input.profileId, now);
  if (target.hireType !== "SALARIED") fail("Replacements apply to salaried hirings only.");
  if (!input.hiringId) fail("Choose the hiring this worker replaces.");
  if (reason.length < 10) fail("Tell us why you are replacing the worker (at least 10 characters).");
  if (reason.length > 500) fail("The reason must be 500 characters or fewer.");
  await enforceRateLimit(rateLimitKey("unlock-request", target.employerId), RATE_LIMITS.unlockRequest, now);

  return serializable(async (tx) => {
    const hiring = await tx.contactUnlock.findFirst({ where: { id: input.hiringId, employerId: target.employerId, ...HIRING_WHERE }, select: { id: true, candidateId: true } });
    if (!hiring) fail("Choose the hiring this worker replaces.");
    if (hiring.candidateId === target.candidateId) fail("This is the worker you already hired.");
    const used = await tx.contactUnlock.count({ where: { replacesId: hiring.id } });
    if (used >= MAX_REPLACEMENTS) fail(`Both replacements for this hiring have been used. Another worker counts as a new hiring, with the service fee.`);

    const where = { employerId_candidateId: { employerId: target.employerId, candidateId: target.candidateId } };
    const existing = await tx.contactUnlock.findUnique({ where });
    if (existing?.status === "UNLOCKED") fail("You have already unlocked this worker's contact details.");
    if (existing?.status === "PENDING" && existing.viaTransfer) fail("Your payment for this worker is waiting for confirmation. Cancel that request first.");
    const data = {
      hireType: "SALARIED" as const, amount: 0, status: "UNLOCKED" as const, viaTransfer: false, unlockedAt: now, requestedReference: null, paymentReference: null,
      reviewedById: null, reviewNote: `Free replacement ${used + 1} of ${MAX_REPLACEMENTS}`, replacesId: hiring.id, replacementReason: reason,
    };
    const unlock = existing
      ? await tx.contactUnlock.update({ where: { id: existing.id }, data, select: { id: true } })
      : await tx.contactUnlock.create({ data: { employerId: target.employerId, candidateId: target.candidateId, ...data }, select: { id: true } });
    return { id: unlock.id, number: used + 1, left: MAX_REPLACEMENTS - used - 1 };
  }, "This hiring changed at the same time. Refresh the page and try again.");
}

/** Recent replacements with the employer's reason, for administrators to watch for misuse. */
export async function listRecentReplacements() {
  return prisma.contactUnlock.findMany({
    where: { replacesId: { not: null } },
    orderBy: [{ unlockedAt: "desc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true, unlockedAt: true, replacementReason: true, reviewNote: true,
      employer: { select: { fullName: true, email: true, employerProfile: { select: { companyName: true } } } },
      candidate: { select: { candidateProfile: { select: { headline: true } } } },
      replaces: { select: { candidate: { select: { candidateProfile: { select: { headline: true } } } } } },
    },
  });
}

/** Withdraws the employer's own request that has not been confirmed yet. */
export async function cancelUnlockRequest(actor: Actor | null, unlockId: string) {
  if (actor?.userType !== "EMPLOYER") fail("Employer access required.");
  const removed = await prisma.contactUnlock.deleteMany({ where: { id: unlockId, employerId: actor.id, status: "PENDING" } });
  if (!removed.count) fail("This request has already been reviewed.");
}

/** Called once the gateway confirms a card payment for an unlock. Safe to repeat. */
export async function completeUnlockPayment(payment: { id: string; unlockId: string; providerRef: string | null }, now: Date) {
  await serializable(async (tx) => {
    const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: { not: "PAID" } }, data: { status: "PAID", paidAt: now } });
    if (!claimed.count) return;
    await tx.contactUnlock.updateMany({
      where: { id: payment.unlockId, status: { not: "UNLOCKED" } },
      data: { status: "UNLOCKED", unlockedAt: now, viaTransfer: false, paymentReference: `Safepay ${payment.providerRef ?? ""}`.trim(), reviewNote: "Paid online. Confirmed automatically with the payment provider." },
    });
  }, "The payment is being confirmed. Refresh the page in a moment.");
}

export const UNLOCK_DECISIONS = ["approve", "reject"] as const;

/** An administrator confirms (or refuses) a transfer payment for an unlock. */
export async function reviewUnlockRequest(actor: Actor | null, input: { unlockId: string; decision: string; paymentReference: string; note: string }, now = new Date()) {
  requireAdmin(actor);
  const note = input.note.trim();
  if (note.length > 500) fail("Review note must be 500 characters or fewer.");
  const approve = input.decision === "approve";
  if (!approve && input.decision !== "reject") fail("Choose approve or reject.");
  const paymentReference = input.paymentReference.trim();
  if (approve && !REFERENCE_PATTERN.test(paymentReference)) fail("Enter the confirmed external payment reference (3–100 characters) before approving.");
  if (!approve && !note) fail("Give a short reason for rejecting, so the employer knows what to fix.");

  await serializable(async (tx) => {
    const updated = await tx.contactUnlock.updateMany({
      where: { id: input.unlockId, status: "PENDING", viaTransfer: true },
      data: approve
        ? { status: "UNLOCKED", unlockedAt: now, paymentReference, reviewedById: actor.id, reviewNote: note || null }
        : { status: "REJECTED", reviewedById: actor.id, reviewNote: note },
    });
    if (!updated.count) fail("This request has already been reviewed.");
    await logAdminAction(tx, actor.id, approve ? "CONTACT_UNLOCK_APPROVED" : "CONTACT_UNLOCK_REJECTED", { type: "ContactUnlock", id: input.unlockId }, approve ? { paymentReference } : { note });
  }, "This request changed at the same time. Refresh the page and try again.");
}

export async function listPendingUnlockRequests() {
  return prisma.contactUnlock.findMany({
    where: { status: "PENDING", viaTransfer: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true, hireType: true, amount: true, requestedReference: true, createdAt: true,
      employer: { select: { fullName: true, email: true, employerProfile: { select: { companyName: true } } } },
      candidate: { select: { candidateProfile: { select: { id: true, headline: true } } } },
    },
  });
}

export function countPendingUnlockRequests() {
  return prisma.contactUnlock.count({ where: { status: "PENDING", viaTransfer: true } });
}

/** The employer's own unlock record for one worker profile, in any state. */
export async function getUnlockForProfile(actor: Actor | null, profileId: string) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return null;
  return prisma.contactUnlock.findFirst({
    where: { employerId: actor.id, candidate: { candidateProfile: { id: profileId } } },
    select: { id: true, status: true, hireType: true, amount: true, viaTransfer: true, requestedReference: true, reviewNote: true, unlockedAt: true, createdAt: true, replacesId: true },
  });
}

const CONTACT_SELECT = { fullName: true, email: true, phone: true, city: true, candidateCv: { select: { fileName: true } } } as const;

/** A worker's contact details, only for an employer who has paid to unlock that worker. Otherwise null. */
export async function getUnlockedContact(actor: Actor | null, profileId: string) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return null;
  const unlock = await prisma.contactUnlock.findFirst({
    where: { employerId: actor.id, status: "UNLOCKED", candidate: { candidateProfile: { id: profileId } } },
    select: { candidate: { select: CONTACT_SELECT } },
  });
  return unlock?.candidate ?? null;
}

/** Everything the employer has unlocked or asked to unlock, newest first. */
export async function listUnlocks(actor: Actor | null) {
  if (actor?.userType !== "EMPLOYER") return [];
  const rows = await prisma.contactUnlock.findMany({
    where: { employerId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 200,
    select: {
      id: true, status: true, hireType: true, amount: true, viaTransfer: true, requestedReference: true, paymentReference: true, reviewNote: true, unlockedAt: true, createdAt: true,
      replacesId: true, replacementReason: true, _count: { select: { replacements: true } },
      candidate: { select: { ...CONTACT_SELECT, candidateProfile: { select: { id: true, headline: true, skills: true, experienceYears: true } } } },
    },
  });
  // Contact details leave this function only for unlocked rows; a card checkout that was never paid is not a request.
  return rows
    .filter((row) => row.status !== "PENDING" || row.viaTransfer)
    .map(({ candidate, _count, ...row }) => ({
      ...row,
      /** For a paid salaried hiring: free replacements still available. Null for everything else. */
      replacementsLeft: row.status === "UNLOCKED" && row.hireType === "SALARIED" && !row.replacesId && row.amount > 0 ? Math.max(0, MAX_REPLACEMENTS - _count.replacements) : null,
      profile: candidate.candidateProfile,
      contact: row.status === "UNLOCKED" ? { fullName: candidate.fullName, email: candidate.email, phone: candidate.phone, city: candidate.city, cvFileName: candidate.candidateCv?.fileName ?? null } : null,
    }));
}

/** The CV of a worker this employer has unlocked. Null otherwise, so callers answer "not found". */
export async function getUnlockedCvFile(actor: Actor | null, profileId: string) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return null;
  const unlock = await prisma.contactUnlock.findFirst({
    where: { employerId: actor.id, status: "UNLOCKED", candidate: { candidateProfile: { id: profileId } } },
    select: { candidateId: true },
  });
  if (!unlock) return null;
  return prisma.candidateCv.findUnique({ where: { userId: unlock.candidateId }, select: { fileName: true, data: true } });
}
