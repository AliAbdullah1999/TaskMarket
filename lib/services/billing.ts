import type { Prisma } from "@prisma/client";
import { PLANS } from "../constants";
import { prisma } from "../db";
import { getMembershipOverview } from "../entitlements";
import type { Actor } from "./jobs";
import { plansForRole } from "./memberships";

/**
 * Billing: what a member has paid for, and a receipt for each paid membership period.
 * Nothing here charges anyone. Payments are taken by lib/services/payments.ts (card) or
 * confirmed by an administrator (bank transfer, JazzCash, Easypaisa).
 */
const BILLING_SELECT = {
  id: true,
  plan: true,
  status: true,
  amount: true,
  paymentReference: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  reviewedAt: true,
  createdAt: true,
  payment: { select: { provider: true, paidAt: true } },
} satisfies Prisma.SubscriptionSelect;

type BillingRow = Prisma.SubscriptionGetPayload<{ select: typeof BILLING_SELECT }>;

/** A membership period that was paid for: activated at some point, whatever its state now. */
function isPaid(row: { status: string; reviewedAt: Date | null; currentPeriodStart: Date | null }) {
  return (row.status === "ACTIVE" || row.status === "EXPIRED") && row.reviewedAt !== null && row.currentPeriodStart !== null;
}

export function paymentMethodLabel(row: { payment: { provider: string } | null }) {
  return row.payment ? "Card (online payment)" : "Bank transfer or mobile wallet";
}

/** Stable and unique: the month the payment was confirmed plus the end of the record's id. */
export function receiptNumber(row: { id: string; reviewedAt: Date | null }) {
  const issued = row.reviewedAt ?? new Date(0);
  const month = `${issued.getUTCFullYear()}${String(issued.getUTCMonth() + 1).padStart(2, "0")}`;
  return `R-${month}-${row.id.slice(-8).toUpperCase()}`;
}

function entry(row: BillingRow) {
  const paid = isPaid(row);
  return {
    id: row.id,
    plan: row.plan,
    status: row.status,
    amount: row.amount,
    method: paymentMethodLabel(row),
    reference: row.paymentReference,
    periodStart: row.currentPeriodStart,
    periodEnd: row.currentPeriodEnd,
    requestedAt: row.createdAt,
    paidAt: paid ? row.payment?.paidAt ?? row.reviewedAt : null,
    /** A receipt needs a recorded amount. Periods activated before amounts were recorded have none. */
    receiptNumber: paid && row.amount !== null ? receiptNumber(row) : null,
  };
}

export type BillingEntry = ReturnType<typeof entry>;

/** The member's own billing page: current membership, every membership record, and unfinished card payments. */
export async function getBillingOverview(actor: Actor | null, now = new Date()) {
  const plans = actor ? plansForRole(actor.userType) : [];
  if (!actor || !plans.length) return null;
  const [membership, rows, unfinished] = await Promise.all([
    getMembershipOverview(prisma, actor.id, plans, now),
    prisma.subscription.findMany({ where: { userId: actor.id }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 100, select: BILLING_SELECT }),
    // Checkouts that never became a membership. Shown so a member can see that nothing was charged.
    prisma.payment.findMany({
      where: { userId: actor.id, status: { not: "PAID" }, plan: { not: null } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 10,
      select: { id: true, plan: true, amount: true, status: true, createdAt: true },
    }),
  ]);
  const entries = rows.map(entry);
  const totalPaid = entries.reduce((sum, item) => sum + (item.paidAt && item.amount ? item.amount : 0), 0);
  // The plan the member holds now, or the entry plan when they hold none.
  return { plan: PLANS[membership.active?.plan ?? plans[0]], membership, entries, unfinished, totalPaid };
}

/**
 * One receipt. Only the member it belongs to, or an administrator helping them, can open
 * it; anyone else gets null, exactly as for a receipt that does not exist.
 */
export async function getReceipt(actor: Actor | null, subscriptionId: string) {
  if (!actor || !subscriptionId) return null;
  const row = await prisma.subscription.findFirst({
    where: actor.userType === "ADMIN" ? { id: subscriptionId } : { id: subscriptionId, userId: actor.id },
    select: { ...BILLING_SELECT, user: { select: { fullName: true, email: true, city: true, employerProfile: { select: { companyName: true } } } } },
  });
  if (!row || !isPaid(row) || row.amount === null) return null;
  return {
    ...entry(row),
    number: receiptNumber(row),
    amount: row.amount,
    planName: PLANS[row.plan].name,
    billedTo: { name: row.user.employerProfile?.companyName ?? row.user.fullName, contact: row.user.fullName, email: row.user.email, city: row.user.city },
  };
}
