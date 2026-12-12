import { PLAN_PRICES } from "../constants";
import { prisma } from "../db";
import { appUrl } from "../email";
import { fail } from "../errors";
import { notifyMembershipReviewed } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { type PaymentGateway, safepay, safepayConfigured } from "../safepay";
import { addDays } from "../time";
import { serializable } from "../transactions";
import type { Actor } from "./jobs";
import { assertMayStartMembership, nextMembershipPeriod, parsePlanForActor } from "./memberships";
import { completeUnlockPayment } from "./unlocks";

/** An unpaid checkout older than this is closed. Safepay's checkout token lasts one hour. */
const PENDING_PAYMENT_DAYS = 2;

export function onlinePaymentEnabled() {
  return safepayConfigured();
}

/**
 * Starts an online payment for the member's plan and returns the gateway page to send
 * them to. Nothing is activated here: the membership starts only in confirmPayment,
 * after the gateway confirms the money was received.
 */
export async function startCheckout(actor: Actor | null, input: { plan: string }, now = new Date(), gateway: PaymentGateway = safepay) {
  if (!actor) fail("Please log in to buy a plan.");
  const plan = parsePlanForActor(actor, input.plan);
  if (gateway === safepay && !onlinePaymentEnabled()) fail("Online payment is not available. Please submit a plan request instead.");

  await enforceRateLimit(rateLimitKey("checkout", actor.id), RATE_LIMITS.checkoutStart);

  // The price always comes from the server's own catalogue, never from the form.
  const amount = PLAN_PRICES[plan];
  const payment = await serializable(async (tx) => {
    await assertMayStartMembership(tx, actor.id, plan, now);
    return tx.payment.create({ data: { userId: actor.id, plan, amount, provider: "SAFEPAY" }, select: { id: true } });
  }, "Your membership changed at the same time. Refresh the page and try again.");

  try {
    const checkout = await gateway.createCheckout({
      amount,
      orderId: payment.id,
      redirectUrl: appUrl(`/pricing/return?payment=${payment.id}`),
      cancelUrl: appUrl("/pricing?payment=cancelled"),
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { providerRef: checkout.reference } });
    return { paymentId: payment.id, url: checkout.url };
  } catch (error) {
    console.error("[payments] could not start checkout", error instanceof Error ? error.message : error);
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } }).catch(() => undefined);
    fail("We could not reach the payment provider. Nothing was charged. Please try again in a moment.");
  }
}

export type PaymentOutcome = "paid" | "pending" | "unknown";

/**
 * Asks the gateway whether a payment was received and, if so, activates the membership
 * exactly once. Safe to call any number of times and from several places at once (the
 * return page, the webhook and the daily job): the payment row is claimed inside the
 * same transaction that creates the membership.
 */
export async function confirmPayment(paymentId: string, now = new Date(), gateway: PaymentGateway = safepay): Promise<PaymentOutcome> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return "unknown";
  if (payment.status === "PAID") return "paid";
  if (!payment.providerRef) return "pending";

  let state: "paid" | "unpaid";
  try {
    state = await gateway.fetchPaymentState(payment.providerRef);
  } catch (error) {
    console.error("[payments] could not check payment", error instanceof Error ? error.message : error);
    return "pending";
  }
  if (state !== "paid") return "pending";

  // A payment is for a contact unlock or for a membership plan, never both.
  if (payment.unlockId) {
    await completeUnlockPayment({ id: payment.id, unlockId: payment.unlockId, providerRef: payment.providerRef }, now);
    return "paid";
  }
  const plan = payment.plan;
  if (!plan) return "unknown";

  const subscriptionId = await serializable(async (tx) => {
    // A checkout that was closed as unpaid and then turns out to be paid is still honoured.
    const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: { not: "PAID" } }, data: { status: "PAID", paidAt: now } });
    if (!claimed.count) return null;
    const { start, end } = await nextMembershipPeriod(tx, payment.userId, plan, now);
    const subscription = await tx.subscription.create({
      data: {
        userId: payment.userId,
        plan,
        status: "ACTIVE",
        amount: payment.amount,
        paymentReference: `Safepay ${payment.providerRef}`,
        currentPeriodStart: start,
        currentPeriodEnd: end,
        reviewedAt: now,
        reviewNote: "Paid online. Confirmed automatically with the payment provider.",
      },
      select: { id: true },
    });
    await tx.payment.update({ where: { id: payment.id }, data: { subscriptionId: subscription.id } });
    return subscription.id;
  }, "The payment is being confirmed. Refresh the page in a moment.");
  if (subscriptionId) await notifyMembershipReviewed(subscriptionId);
  return "paid";
}

/** For the page the member returns to after paying: only the payment's owner may trigger the check. */
export async function confirmPaymentForMember(actor: Actor | null, paymentId: string, now = new Date(), gateway: PaymentGateway = safepay): Promise<PaymentOutcome> {
  if (!actor || !paymentId) return "unknown";
  const owned = await prisma.payment.findFirst({ where: { id: paymentId, userId: actor.id }, select: { id: true } });
  return owned ? confirmPayment(owned.id, now, gateway) : "unknown";
}

/** A checkout the member returns from is recent: the gateway's checkout token lasts one hour. */
const RETURN_WINDOW_HOURS = 3;

/**
 * For the page the member returns to after paying. Gateways differ in how they hand the
 * return address back (extra parameters appended, the original query rewritten), so the
 * payment is found from whatever arrived: our own id, the gateway's reference, or failing
 * both the member's most recent unfinished checkout. Every lookup is limited to payments
 * that belong to the signed-in member, and the hints decide only which payment to ask
 * the gateway about, never whether it was paid.
 */
export async function confirmReturnedPayment(
  actor: Actor | null,
  hints: { ids: (string | null | undefined)[]; references: (string | null | undefined)[] },
  now = new Date(),
  gateway: PaymentGateway = safepay,
): Promise<PaymentOutcome> {
  if (!actor) return "unknown";
  // Our ids and the gateway's references are plain tokens; anything after one is noise added on the way back.
  const clean = (values: (string | null | undefined)[]) => values.map((value) => /^[A-Za-z0-9_-]{8,100}/.exec(value?.trim() ?? "")?.[0]).filter((value): value is string => Boolean(value));
  const ids = clean(hints.ids);
  const references = clean(hints.references);
  const named = ids.length || references.length
    ? await prisma.payment.findFirst({
        where: { userId: actor.id, OR: [...(ids.length ? [{ id: { in: ids } }] : []), ...(references.length ? [{ providerRef: { in: references } }] : [])] },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      })
    : null;
  const payment = named ?? await prisma.payment.findFirst({
    where: { userId: actor.id, status: "PENDING", providerRef: { not: null }, createdAt: { gt: new Date(now.getTime() - RETURN_WINDOW_HOURS * 60 * 60 * 1000) } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return payment ? confirmPayment(payment.id, now, gateway) : "unknown";
}

/** For the webhook: looks the payment up by the gateway's reference. */
export async function confirmPaymentByReference(reference: string, now = new Date(), gateway: PaymentGateway = safepay): Promise<PaymentOutcome> {
  if (!reference) return "unknown";
  const payment = await prisma.payment.findUnique({ where: { providerRef: reference }, select: { id: true } });
  return payment ? confirmPayment(payment.id, now, gateway) : "unknown";
}

/**
 * Daily: re-checks recent unpaid checkouts, which catches a member who paid and then
 * closed the browser before returning, and closes checkouts that were abandoned.
 */
export async function reconcilePayments(now = new Date(), gateway: PaymentGateway = safepay) {
  if (gateway === safepay && !onlinePaymentEnabled()) return { confirmedPayments: 0 };
  const cutoff = addDays(now, -PENDING_PAYMENT_DAYS);
  const pending = await prisma.payment.findMany({
    where: { status: "PENDING", providerRef: { not: null }, createdAt: { gt: cutoff } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  let confirmedPayments = 0;
  for (const payment of pending) if ((await confirmPayment(payment.id, now, gateway)) === "paid") confirmedPayments += 1;
  await prisma.payment.updateMany({ where: { status: "PENDING", createdAt: { lte: cutoff } }, data: { status: "FAILED" } });
  return { confirmedPayments };
}
