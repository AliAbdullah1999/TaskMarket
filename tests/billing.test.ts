import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { PLAN_PRICES } from "../lib/constants";
import { testOutbox } from "../lib/email";
import type { PaymentGateway } from "../lib/safepay";
import { exportAccountData } from "../lib/services/accounts";
import { getBillingOverview, getReceipt, receiptNumber } from "../lib/services/billing";
import { requestMembership, reviewMembershipRequest } from "../lib/services/memberships";
import { confirmPayment, startCheckout } from "../lib/services/payments";
import { addDays } from "../lib/time";
import { activateMembership, createUser, prisma, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const now = new Date("2026-12-11T08:00:00Z");

/** A gateway that reports every checkout as paid. */
const paidGateway: PaymentGateway = {
  async createCheckout(input) {
    return { reference: `track_billing-${input.orderId}`, url: "https://pay.example/checkout" };
  },
  async fetchPaymentState() {
    return "paid";
  },
};

async function approvedByTransfer(userType: "CANDIDATE" | "EMPLOYER" = "EMPLOYER") {
  const member = await createUser(userType);
  const admin = await createUser("ADMIN");
  const plan = userType === "EMPLOYER" ? "EMPLOYER_GROWTH" : "CANDIDATE_PRO";
  const request = await requestMembership(member, { plan, reference: "IBFT-777" }, now);
  await reviewMembershipRequest(admin, { subscriptionId: request.id, decision: "approve", paymentReference: "IBFT-777", note: "" }, now);
  return { member, admin, subscriptionId: request.id, plan } as const;
}

describe("recording what was paid", () => {
  test("an approved bank transfer records the catalogue price", async () => {
    const { subscriptionId } = await approvedByTransfer();
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).amount, PLAN_PRICES.EMPLOYER_GROWTH);
  });

  test("a card payment records the amount that was charged", async () => {
    const candidate = await createUser("CANDIDATE");
    const checkout = await startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, paidGateway);
    // The price in the catalogue could change between checkout and confirmation; the charge is what counts.
    await prisma.payment.update({ where: { id: checkout.paymentId }, data: { amount: 1200 } });
    assert.equal(await confirmPayment(checkout.paymentId, now, paidGateway), "paid");
    const subscription = await prisma.subscription.findFirstOrThrow({ where: { userId: candidate.id } });
    assert.equal(subscription.amount, 1200);
  });

  test("requests that are pending or rejected record no amount", async () => {
    const member = await createUser("EMPLOYER");
    const admin = await createUser("ADMIN");
    const request = await requestMembership(member, { plan: "EMPLOYER_GROWTH", reference: "" }, now);
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: request.id } })).amount, null);
    await reviewMembershipRequest(admin, { subscriptionId: request.id, decision: "reject", paymentReference: "", note: "No payment found" }, now);
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: request.id } })).amount, null);
    assert.equal(await getReceipt(member, request.id), null);
  });
});

describe("billing overview", () => {
  test("lists paid periods with method, amount and receipt, and totals them", async () => {
    const { member, subscriptionId } = await approvedByTransfer();
    const billing = await getBillingOverview(member, now);
    assert.ok(billing);
    assert.equal(billing.plan.plan, "EMPLOYER_GROWTH");
    assert.equal(billing.membership.active?.id, subscriptionId);
    assert.equal(billing.totalPaid, PLAN_PRICES.EMPLOYER_GROWTH);
    const [entry] = billing.entries;
    assert.deepEqual([entry.amount, entry.method, entry.reference], [9999, "Bank transfer or mobile wallet", "IBFT-777"]);
    assert.equal(entry.receiptNumber, `R-202612-${subscriptionId.slice(-8).toUpperCase()}`);
    assert.equal(entry.paidAt?.getTime(), now.getTime());
  });

  test("card payments are labelled, and unfinished checkouts are listed separately", async () => {
    const candidate = await createUser("CANDIDATE");
    const unpaid: PaymentGateway = { ...paidGateway, fetchPaymentState: async () => "unpaid" };
    await startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, unpaid);
    const paid = await startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, paidGateway);
    await confirmPayment(paid.paymentId, now, paidGateway);
    const billing = (await getBillingOverview(candidate, now))!;
    assert.deepEqual(billing.entries.map((entry) => entry.method), ["Card (online payment)"]);
    assert.equal(billing.unfinished.length, 1);
    assert.equal(billing.totalPaid, PLAN_PRICES.CANDIDATE_PRO);
  });

  test("a period with no recorded amount is shown without a receipt and left out of the total", async () => {
    const member = await createUser("CANDIDATE");
    const legacy = await activateMembership(member.id, "CANDIDATE_PRO", { start: addDays(now, -5), end: addDays(now, 25) });
    await prisma.subscription.update({ where: { id: legacy.id }, data: { reviewedAt: addDays(now, -5) } });
    const billing = (await getBillingOverview(member, now))!;
    assert.deepEqual([billing.entries[0].amount, billing.entries[0].receiptNumber, billing.totalPaid], [null, null, 0]);
    assert.ok(billing.entries[0].paidAt);
    assert.equal(await getReceipt(member, legacy.id), null);
  });

  test("is only for candidates and employers, and only shows their own records", async () => {
    const { member } = await approvedByTransfer();
    const other = await createUser("EMPLOYER");
    assert.equal(await getBillingOverview(null, now), null);
    assert.equal(await getBillingOverview(await createUser("ADMIN"), now), null);
    const billing = (await getBillingOverview(other, now))!;
    assert.deepEqual([billing.entries.length, billing.totalPaid, billing.membership.active], [0, 0, null]);
    assert.equal((await getBillingOverview(member, now))!.entries.length, 1);
  });
});

describe("receipts", () => {
  test("show who paid, what for, how and how much", async () => {
    const { member, subscriptionId } = await approvedByTransfer();
    const receipt = (await getReceipt(member, subscriptionId))!;
    const account = await prisma.user.findUniqueOrThrow({ where: { id: member.id }, include: { employerProfile: true } });
    assert.equal(receipt.number, receiptNumber({ id: subscriptionId, reviewedAt: now }));
    assert.equal(receipt.amount, 9999);
    assert.equal(receipt.planName, "Employer Growth");
    assert.deepEqual([receipt.billedTo.name, receipt.billedTo.contact, receipt.billedTo.email], [account.employerProfile!.companyName, account.fullName, account.email]);
    assert.equal(receipt.periodEnd!.getTime(), addDays(now, 30).getTime());
    assert.equal(receipt.reference, "IBFT-777");
  });

  test("only the member and administrators can open a receipt", async () => {
    const { member, admin, subscriptionId } = await approvedByTransfer();
    assert.ok(await getReceipt(member, subscriptionId));
    assert.ok(await getReceipt(admin, subscriptionId));
    for (const actor of [null, await createUser("EMPLOYER"), await createUser("CANDIDATE")]) {
      assert.equal(await getReceipt(actor, subscriptionId), null);
    }
    assert.equal(await getReceipt(member, "no-such-id"), null);
    assert.equal(await getReceipt(member, ""), null);
  });

  test("a receipt outlives the membership period and a later price is not applied to it", async () => {
    const { member, subscriptionId } = await approvedByTransfer("CANDIDATE");
    await prisma.subscription.update({ where: { id: subscriptionId }, data: { status: "EXPIRED" } });
    const receipt = (await getReceipt(member, subscriptionId))!;
    assert.equal(receipt.amount, PLAN_PRICES.CANDIDATE_PRO);
    assert.equal((await getBillingOverview(member, addDays(now, 60)))!.entries[0].receiptNumber, receipt.number);
  });

  test("the activation email carries the amount and a link to the receipt", async () => {
    const { member, subscriptionId } = await approvedByTransfer();
    const email = testOutbox.find((item) => item.to === member.email && /membership is active/.test(item.subject));
    assert.ok(email);
    assert.match(email.text, /Amount paid: PKR 9,999/);
    assert.ok(email.text.includes(`/billing/receipts/${subscriptionId}`));
  });

  test("the account export includes the amount paid", async () => {
    const { member } = await approvedByTransfer();
    const exported = await exportAccountData(member);
    assert.equal(exported.account.subscriptions[0].amount, 9999);
  });
});
