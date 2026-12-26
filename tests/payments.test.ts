import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, beforeEach, describe, test } from "node:test";
import { PLAN_PRICES } from "../lib/constants";
import { testOutbox } from "../lib/email";
import { hasActivePlan } from "../lib/entitlements";
import { type PaymentGateway, safepay, safepayConfigured, verifySafepayWebhook } from "../lib/safepay";
import { exportAccountData } from "../lib/services/accounts";
import { requestMembership } from "../lib/services/memberships";
import { confirmPayment, confirmPaymentByReference, confirmPaymentForMember, confirmReturnedPayment, reconcilePayments, startCheckout } from "../lib/services/payments";
import { addDays } from "../lib/time";
import { activateMembership, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

/** Stands in for Safepay: remembers what was asked and answers "paid" only for references marked paid. */
function fakeGateway() {
  const paid = new Set<string>();
  const created: { amount: number; orderId: string; redirectUrl: string; cancelUrl: string }[] = [];
  let down = false;
  const gateway: PaymentGateway = {
    async createCheckout(input) {
      if (down) throw new Error("gateway down");
      created.push(input);
      const reference = `track_fake-${created.length}-${input.orderId}`;
      return { reference, url: `https://pay.example/checkout?tracker=${reference}` };
    },
    async fetchPaymentState(reference) {
      if (down) throw new Error("gateway down");
      return paid.has(reference) ? "paid" : "unpaid";
    },
  };
  return { gateway, paid, created, setDown: (value: boolean) => (down = value) };
}

const now = new Date("2026-11-30T08:00:00Z");

describe("starting an online payment", () => {
  test("the price comes from the catalogue and nothing is activated yet", async () => {
    const employer = await createUser("EMPLOYER");
    const fake = fakeGateway();
    const checkout = await startCheckout(employer, { plan: "EMPLOYER_GROWTH" }, now, fake.gateway);
    assert.match(checkout.url, /^https:\/\/pay\.example\/checkout/);
    assert.equal(fake.created[0].amount, PLAN_PRICES.EMPLOYER_GROWTH);
    assert.match(fake.created[0].redirectUrl, new RegExp(`/pricing/return\\?payment=${checkout.paymentId}$`));
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    assert.equal(payment.status, "PENDING");
    assert.equal(payment.amount, 5000);
    assert.equal(await prisma.subscription.count(), 0);
    assert.equal(await hasActivePlan(prisma, employer.id, "EMPLOYER_GROWTH", now), false);
  });

  test("a member can only buy the plan for their own role", async () => {
    const fake = fakeGateway();
    const candidate = await createUser("CANDIDATE");
    await rejectsWith(startCheckout(candidate, { plan: "EMPLOYER_GROWTH" }, now, fake.gateway), /not available for this account type/);
    await rejectsWith(startCheckout(await createUser("ADMIN"), { plan: "CANDIDATE_PRO" }, now, fake.gateway), /does not have membership plans/);
    await rejectsWith(startCheckout(null, { plan: "CANDIDATE_PRO" }, now, fake.gateway), /log in/);
    assert.equal(await prisma.payment.count(), 0);
  });

  test("the same rules as plan requests apply", async () => {
    const fake = fakeGateway();
    const waiting = await createUser("CANDIDATE");
    await requestMembership(waiting, { plan: "CANDIDATE_PRO", reference: "" }, now);
    await rejectsWith(startCheckout(waiting, { plan: "CANDIDATE_PRO" }, now, fake.gateway), /awaiting review/);
    const member = await createUser("CANDIDATE");
    await activateMembership(member.id, "CANDIDATE_PRO", { start: addDays(now, -1), end: addDays(now, 29) });
    await rejectsWith(startCheckout(member, { plan: "CANDIDATE_PRO" }, now, fake.gateway), /already have an active plan/);
    await startCheckout(member, { plan: "CANDIDATE_PRO" }, addDays(now, 25), fake.gateway);
  });

  test("without the provider's keys the real gateway is refused, and an outage charges nothing", async () => {
    const candidate = await createUser("CANDIDATE");
    assert.equal(safepayConfigured(), false);
    await rejectsWith(startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now), /not available/);
    const fake = fakeGateway();
    fake.setDown(true);
    await rejectsWith(startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, fake.gateway), /Nothing was charged/);
    assert.deepEqual((await prisma.payment.findMany()).map((payment) => payment.status), ["FAILED"]);
  });

  test("checkouts are rate limited", async () => {
    const candidate = await createUser("CANDIDATE");
    const fake = fakeGateway();
    for (let i = 0; i < 10; i += 1) await startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, fake.gateway);
    await rejectsWith(startCheckout(candidate, { plan: "CANDIDATE_PRO" }, now, fake.gateway), /Too many attempts/);
  });
});

describe("confirming a payment", () => {
  async function checkout(userType: "CANDIDATE" | "EMPLOYER" = "CANDIDATE") {
    const member = await createUser(userType);
    const fake = fakeGateway();
    const started = await startCheckout(member, { plan: userType === "CANDIDATE" ? "CANDIDATE_PRO" : "EMPLOYER_GROWTH" }, now, fake.gateway);
    const reference = (await prisma.payment.findUniqueOrThrow({ where: { id: started.paymentId } })).providerRef!;
    return { member, fake, paymentId: started.paymentId, reference };
  }

  test("returning from the provider without paying activates nothing", async () => {
    const { member, fake, paymentId } = await checkout();
    assert.equal(await confirmPaymentForMember(member, paymentId, now, fake.gateway), "pending");
    assert.equal(await prisma.subscription.count(), 0);
    assert.equal(testOutbox.length, 0);
  });

  test("a confirmed payment starts a one-year membership and emails the member", async () => {
    const { member, fake, paymentId, reference } = await checkout();
    fake.paid.add(reference);
    assert.equal(await confirmPaymentForMember(member, paymentId, now, fake.gateway), "paid");
    const subscription = await prisma.subscription.findFirstOrThrow({ where: { userId: member.id } });
    assert.equal(subscription.status, "ACTIVE");
    assert.equal(subscription.currentPeriodStart?.getTime(), now.getTime());
    assert.equal(subscription.currentPeriodEnd?.getTime(), addDays(now, 365).getTime());
    assert.equal(subscription.paymentReference, `Safepay ${reference}`);
    assert.equal(await hasActivePlan(prisma, member.id, "CANDIDATE_PRO", addDays(now, 1)), true);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    assert.equal(payment.status, "PAID");
    assert.equal(payment.subscriptionId, subscription.id);
    assert.equal(testOutbox.length, 1);
    assert.match(testOutbox[0].subject, /Candidate Pro membership is active/);
  });

  test("confirming again, or from several places at once, creates one membership", async () => {
    const { member, fake, paymentId, reference } = await checkout("EMPLOYER");
    fake.paid.add(reference);
    const outcomes = await Promise.all([
      confirmPaymentForMember(member, paymentId, now, fake.gateway),
      confirmPaymentByReference(reference, now, fake.gateway),
      confirmPayment(paymentId, now, fake.gateway),
      reconcilePayments(now, fake.gateway),
    ]);
    assert.ok(outcomes.slice(0, 3).every((outcome) => outcome === "paid" || outcome === "pending"));
    assert.equal(await confirmPayment(paymentId, now, fake.gateway), "paid");
    assert.equal(await prisma.subscription.count({ where: { userId: member.id } }), 1);
    assert.equal(testOutbox.length, 1);
  });

  test("only the payment's owner can trigger the check from the return page", async () => {
    const { fake, paymentId, reference } = await checkout();
    fake.paid.add(reference);
    assert.equal(await confirmPaymentForMember(await createUser("CANDIDATE"), paymentId, now, fake.gateway), "unknown");
    assert.equal(await confirmPaymentForMember(null, paymentId, now, fake.gateway), "unknown");
    assert.equal(await confirmPaymentForMember(await createUser("CANDIDATE"), "made-up-id", now, fake.gateway), "unknown");
    assert.equal(await prisma.subscription.count(), 0);
  });

  test("an unknown reference from a webhook changes nothing", async () => {
    const { fake } = await checkout();
    fake.paid.add("track_somebody-else");
    assert.equal(await confirmPaymentByReference("track_somebody-else", now, fake.gateway), "unknown");
    assert.equal(await confirmPaymentByReference("", now, fake.gateway), "unknown");
    assert.equal(await prisma.subscription.count(), 0);
  });

  test("a renewal paid early starts when the current period ends", async () => {
    const member = await createUser("CANDIDATE");
    const fake = fakeGateway();
    const currentEnd = addDays(now, 3);
    await activateMembership(member.id, "CANDIDATE_PRO", { start: addDays(now, -27), end: currentEnd });
    const started = await startCheckout(member, { plan: "CANDIDATE_PRO" }, now, fake.gateway);
    fake.paid.add((await prisma.payment.findUniqueOrThrow({ where: { id: started.paymentId } })).providerRef!);
    await confirmPayment(started.paymentId, now, fake.gateway);
    const renewal = await prisma.subscription.findFirstOrThrow({ where: { userId: member.id }, orderBy: { currentPeriodEnd: "desc" } });
    assert.equal(renewal.currentPeriodStart?.getTime(), currentEnd.getTime());
    assert.equal(renewal.currentPeriodEnd?.getTime(), addDays(currentEnd, 365).getTime());
  });

  test("the provider being unreachable leaves the payment pending, not failed", async () => {
    const { member, fake, paymentId, reference } = await checkout();
    fake.paid.add(reference);
    fake.setDown(true);
    assert.equal(await confirmPaymentForMember(member, paymentId, now, fake.gateway), "pending");
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status, "PENDING");
    fake.setDown(false);
    assert.equal(await confirmPaymentForMember(member, paymentId, now, fake.gateway), "paid");
  });

  test("the daily job picks up a member who paid and never came back, and closes abandoned checkouts", async () => {
    const paidLater = await checkout();
    const abandoned = await checkout();
    // The database stamps createdAt with the real clock. Pin it to the test's "now", or the
    // two-day cutoff below depends on the day the suite happens to run.
    await prisma.payment.updateMany({ where: { id: { in: [paidLater.paymentId, abandoned.paymentId] } }, data: { createdAt: now } });
    paidLater.fake.paid.add(paidLater.reference);
    const gateway: PaymentGateway = {
      createCheckout: paidLater.fake.gateway.createCheckout,
      fetchPaymentState: async (reference) => (reference === paidLater.reference ? "paid" : "unpaid"),
    };
    assert.deepEqual(await reconcilePayments(addDays(now, 1), gateway), { confirmedPayments: 1 });
    assert.equal(await hasActivePlan(prisma, paidLater.member.id, "CANDIDATE_PRO", addDays(now, 2)), true);
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: abandoned.paymentId } })).status, "PENDING");
    await reconcilePayments(addDays(now, 3), gateway);
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: abandoned.paymentId } })).status, "FAILED");
    assert.equal(await prisma.subscription.count({ where: { userId: abandoned.member.id } }), 0);
  });

  test("the data export lists payments", async () => {
    const { member, paymentId } = await checkout();
    const exported = JSON.stringify(await exportAccountData(member));
    assert.match(exported, /"provider":"SAFEPAY"/);
    assert.match(exported, /"amount":1499/);
    assert.ok(paymentId);
  });
});

describe("Safepay client", () => {
  const sign = (secret: string, body: string) => createHmac("sha512", secret).update(body).digest("hex");

  test("webhook signatures are checked against the raw body", () => {
    const body = '{"token":"evt_1","type":"payment.succeeded","data":{"tracker":"track_abc12345"}}';
    assert.equal(verifySafepayWebhook(body, sign("whsec", body), "whsec"), true);
    assert.equal(verifySafepayWebhook(body, sign("whsec", body).toUpperCase(), "whsec"), true);
    assert.equal(verifySafepayWebhook(body.replace("track_abc12345", "track_evil0000"), sign("whsec", body), "whsec"), false);
    assert.equal(verifySafepayWebhook(body, sign("other", body), "whsec"), false);
    assert.equal(verifySafepayWebhook(body, null, "whsec"), false);
    assert.equal(verifySafepayWebhook(body, "", "whsec"), false);
    assert.equal(verifySafepayWebhook(body, sign("", body), ""), false);
    // The provider's reference implementation signs the compact JSON form.
    const spaced = '{ "data": { "tracker": "track_abc12345" } }';
    assert.equal(verifySafepayWebhook(spaced, sign("whsec", '{"data":{"tracker":"track_abc12345"}}'), "whsec"), true);
  });

  test("checkout and status calls follow the provider's API", async () => {
    const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    const saved = { secret: process.env.SAFEPAY_SECRET_KEY, key: process.env.SAFEPAY_API_KEY, env: process.env.SAFEPAY_ENVIRONMENT };
    process.env.SAFEPAY_SECRET_KEY = "secret-key";
    process.env.SAFEPAY_API_KEY = "sec_public";
    delete process.env.SAFEPAY_ENVIRONMENT;
    let state = "TRACKER_STARTED";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", headers: init?.headers as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const data = url.endsWith("/order/payments/v3/") ? { tracker: { token: "track_0123456789abcdef", state } } : url.endsWith("/client/passport/v1/token") ? "tbt-token" : url.endsWith("track_0123456789abcdef") ? { token: "track_0123456789abcdef", state } : { token: "track_someone-elses-payment", state: "TRACKER_ENDED" };
      return new Response(JSON.stringify({ data }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      const checkout = await safepay.createCheckout({ amount: 1499, orderId: "order1", redirectUrl: "https://app.example/pricing/return?payment=order1", cancelUrl: "https://app.example/pricing?payment=cancelled" });
      assert.equal(checkout.reference, "track_0123456789abcdef");
      assert.equal(calls[0].url, "https://sandbox.api.getsafepay.com/order/payments/v3/");
      assert.equal(calls[0].headers["X-SFPY-MERCHANT-SECRET"], "secret-key");
      assert.deepEqual(calls[0].body, { merchant_api_key: "sec_public", intent: "CYBERSOURCE", mode: "payment", currency: "PKR", amount: 149900, include_fees: false, metadata: { order_id: "order1" } });
      const url = new URL(checkout.url);
      assert.equal(url.origin + url.pathname, "https://sandbox.api.getsafepay.com/embedded/");
      assert.equal(url.searchParams.get("tracker"), "track_0123456789abcdef");
      assert.equal(url.searchParams.get("tbt"), "tbt-token");
      assert.equal(url.searchParams.get("environment"), "sandbox");
      assert.equal(url.searchParams.get("redirect_url"), "https://app.example/pricing/return?payment=order1");
      assert.ok(!checkout.url.includes("secret-key"));

      assert.equal(await safepay.fetchPaymentState("track_0123456789abcdef"), "unpaid");
      state = "TRACKER_ENDED";
      assert.equal(await safepay.fetchPaymentState("track_0123456789abcdef"), "paid");
      assert.equal(calls.at(-1)?.url, "https://sandbox.api.getsafepay.com/reporter/api/v1/payments/track_0123456789abcdef");
      // An answer about a different payment is never accepted as proof for this one.
      assert.equal(await safepay.fetchPaymentState("track_fedcba9876543210"), "unpaid");
      const before = calls.length;
      assert.equal(await safepay.fetchPaymentState("../../admin"), "unpaid");
      assert.equal(calls.length, before, "a malformed reference is never sent to the provider");
    } finally {
      globalThis.fetch = realFetch;
      for (const [name, value] of [["SAFEPAY_SECRET_KEY", saved.secret], ["SAFEPAY_API_KEY", saved.key], ["SAFEPAY_ENVIRONMENT", saved.env]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});

describe("returning from the payment page", () => {
  const none = { ids: [], references: [] };

  test("the payment is found from a mangled id, the provider's reference, or the member's latest checkout", async () => {
    for (const hints of [
      (id: string) => ({ ids: [`${id}?tracker=track_x&sig=abc`], references: [] }),
      (_id: string, reference: string) => ({ ids: [null, undefined, ""], references: [reference] }),
      () => none,
    ]) {
      const member = await createUser("CANDIDATE");
      const fake = fakeGateway();
      const checkout = await startCheckout(member, { plan: "CANDIDATE_PRO" }, now, fake.gateway);
      const { providerRef } = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
      assert.equal(await confirmReturnedPayment(member, hints(checkout.paymentId, providerRef!), now, fake.gateway), "pending");
      fake.paid.add(providerRef!);
      assert.equal(await confirmReturnedPayment(member, hints(checkout.paymentId, providerRef!), now, fake.gateway), "paid");
      assert.equal(await hasActivePlan(prisma, member.id, "CANDIDATE_PRO", now), true);
    }
  });

  test("another member's payment is never confirmed for, or by, someone else", async () => {
    const payer = await createUser("CANDIDATE");
    const other = await createUser("CANDIDATE");
    const fake = fakeGateway();
    const checkout = await startCheckout(payer, { plan: "CANDIDATE_PRO" }, now, fake.gateway);
    const { providerRef } = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    fake.paid.add(providerRef!);
    assert.equal(await confirmReturnedPayment(other, { ids: [checkout.paymentId], references: [providerRef] }, now, fake.gateway), "unknown");
    assert.equal(await confirmReturnedPayment(null, { ids: [checkout.paymentId], references: [] }, now, fake.gateway), "unknown");
    assert.equal(await prisma.subscription.count(), 0);
  });

  test("with nothing to go on, old checkouts are not picked up and an unpaid one activates nothing", async () => {
    const member = await createUser("CANDIDATE");
    const fake = fakeGateway();
    await startCheckout(member, { plan: "CANDIDATE_PRO" }, now, fake.gateway);
    // The checkout row is stamped with the real clock, so the window is measured from it.
    const created = new Date();
    assert.equal(await confirmReturnedPayment(member, none, addDays(created, 1), fake.gateway), "unknown");
    assert.equal(await confirmReturnedPayment(member, none, created, fake.gateway), "pending");
    assert.equal(await prisma.subscription.count(), 0);
  });
});
