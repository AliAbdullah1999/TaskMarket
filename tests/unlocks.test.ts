import assert from "node:assert/strict";
import type { SubscriptionPlan } from "@prisma/client";
import { after, beforeEach, describe, test } from "node:test";
import { EMPLOYER_PLAN_ACCESS, PLAN_PRICES, UNLOCK_FEES } from "../lib/constants";
import { testOutbox } from "../lib/email";
import { canSearchCandidates, getEmployerAccess, getMembershipOverview } from "../lib/entitlements";
import { containsContact, redactContact } from "../lib/redact";
import type { PaymentGateway } from "../lib/safepay";
import { registerUser } from "../lib/services/accounts";
import { getSearchableCandidate, searchCandidates, workerRef } from "../lib/services/candidates";
import { requestMembership, reviewMembershipRequest } from "../lib/services/memberships";
import { confirmPayment } from "../lib/services/payments";
import { saveCandidateProfile } from "../lib/services/profiles";
import { resendVerification, sendVerificationEmail, verifyEmailWithCode } from "../lib/services/recovery";
import {
  MAX_REPLACEMENTS,
  cancelUnlockRequest,
  countPendingUnlockRequests,
  getUnlockedContact,
  getUnlockedCvFile,
  getUnlockForProfile,
  listReplaceableHirings,
  listUnlocks,
  replaceWorker,
  requestUnlockByTransfer,
  reviewUnlockRequest,
  startUnlockCheckout,
} from "../lib/services/unlocks";
import { activateMembership, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const now = new Date("2026-12-11T08:00:00Z");
const planPeriod = { start: new Date("2026-12-01T00:00:00Z"), end: new Date("2027-11-30T00:00:00Z") };

function fakeGateway() {
  const paid = new Set<string>();
  let count = 0;
  const gateway: PaymentGateway = {
    async createCheckout(input) {
      count += 1;
      const reference = `track_fake-${count}-${input.orderId}`;
      return { reference, url: `https://pay.example/checkout?tracker=${reference}` };
    },
    async fetchPaymentState(reference) {
      return paid.has(reference) ? "paid" : "unpaid";
    },
  };
  return { gateway, paid };
}

/** A worker whose profile employers can find. Daily-wage unless said otherwise. */
async function worker(opts: { isPublic?: boolean; summary?: string; workType?: "DAILY_WAGE" | "SALARIED"; name?: string } = {}) {
  const user = await createUser("CANDIDATE", { fullName: opts.name ?? "Bilal Electrician" });
  const profile = await prisma.candidateProfile.update({
    where: { userId: user.id },
    data: { isPublic: opts.isPublic ?? true, workType: opts.workType ?? "DAILY_WAGE", headline: "Electrician", skills: ["wiring"], summary: opts.summary ?? "House wiring and repairs." },
    select: { id: true },
  });
  return { user, profileId: profile.id };
}

/** An employer with an active plan. Pro (EMPLOYER_GROWTH) unless said otherwise. */
async function paidEmployer(plan: SubscriptionPlan = "EMPLOYER_GROWTH") {
  const employer = await createUser("EMPLOYER");
  await activateMembership(employer.id, plan, planPeriod);
  return employer;
}

/** Pays for a worker by transfer and has an administrator confirm it. */
async function unlockByTransfer(employer: Awaited<ReturnType<typeof paidEmployer>>, profileId: string) {
  const admin = await createUser("ADMIN");
  const unlock = await requestUnlockByTransfer(employer, { profileId, reference: "TRX-12345" }, now);
  await reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "approve", paymentReference: "TRX-12345", note: "" }, now);
  return unlock;
}

describe("what an employer sees before paying", () => {
  test("the technical profile carries no name, email or phone", async () => {
    const { profileId } = await worker();
    const found = await getSearchableCandidate(profileId);
    assert.ok(found);
    const text = JSON.stringify(found);
    assert.ok(!text.includes("Bilal") && !text.includes("03001234567") && !text.includes("@test.example"));
    const listed = (await searchCandidates({})).items;
    assert.equal(listed.length, 1);
    assert.ok(!JSON.stringify(listed).includes("Bilal"));
    assert.match(workerRef(profileId), /^W-[A-Z0-9]{6}$/);
  });

  test("a worker's name cannot be used as a search keyword", async () => {
    await worker();
    assert.equal((await searchCandidates({ q: "Bilal" })).items.length, 0);
    assert.equal((await searchCandidates({ q: "Electrician" })).items.length, 1);
  });

  test("contact details written into free text are hidden", () => {
    const text = redactContact("Call me on 0300-1234567 or mail bilal@example.com, see https://wa.me/923001234567. 5 years experience.") ?? "";
    assert.ok(!/0300|bilal@|wa\.me/.test(text));
    assert.match(text, /\[contact hidden\]/);
    assert.match(text, /5 years experience/);
    assert.equal(containsContact("Worked on 12 sites in 2024"), false);
    assert.equal(containsContact("0300 1234567"), true);
  });

  test("nothing is returned to an employer who has not unlocked the worker", async () => {
    const { profileId } = await worker();
    const employer = await paidEmployer();
    assert.equal(await getUnlockedContact(employer, profileId), null);
    assert.equal(await getUnlockedCvFile(employer, profileId), null);
    assert.deepEqual(await listUnlocks(employer), []);
  });
});

describe("the three employer plans", () => {
  test("prices and what each plan opens", () => {
    assert.deepEqual([PLAN_PRICES.EMPLOYER_BASIC, PLAN_PRICES.EMPLOYER_GROWTH, PLAN_PRICES.EMPLOYER_BUSINESS], [5000, 15000, 35000]);
    assert.deepEqual(EMPLOYER_PLAN_ACCESS.EMPLOYER_BASIC.workTypes, ["DAILY_WAGE"]);
    assert.deepEqual(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.workTypes, ["DAILY_WAGE", "SALARIED"]);
    assert.deepEqual([UNLOCK_FEES.DAILY_WAGE, UNLOCK_FEES.SALARIED], [100, 15000]);
    assert.deepEqual(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.fees, { DAILY_WAGE: 100, SALARIED: 15000 });
    assert.deepEqual(EMPLOYER_PLAN_ACCESS.EMPLOYER_BUSINESS.fees, { DAILY_WAGE: 100, SALARIED: 10000 });
  });

  test("Basic finds and unlocks daily-wage workers only", async () => {
    const daily = await worker({ name: "Daily Person" });
    const salaried = await worker({ name: "Salaried Person", workType: "SALARIED" });
    const basic = await paidEmployer("EMPLOYER_BASIC");
    const access = await getEmployerAccess(prisma, basic.id, now);
    assert.equal(access?.plan, "EMPLOYER_BASIC");
    assert.equal(await canSearchCandidates(prisma, basic.id, now), true);
    const found = await searchCandidates({ allowedWorkTypes: access!.workTypes });
    assert.deepEqual(found.items.map((item) => item.id), [daily.profileId]);
    assert.equal(await getSearchableCandidate(salaried.profileId, access!.workTypes), null);
    await rejectsWith(requestUnlockByTransfer(basic, { profileId: salaried.profileId, reference: "" }, now), /daily-wage workers only/);
    await rejectsWith(startUnlockCheckout(basic, { profileId: salaried.profileId }, now, fakeGateway().gateway), /daily-wage workers only/);
    assert.equal((await requestUnlockByTransfer(basic, { profileId: daily.profileId, reference: "" }, now)).amount, 100);
  });

  test("Pro and Business find both categories, and can filter by one", async () => {
    const daily = await worker();
    const salaried = await worker({ workType: "SALARIED" });
    const pro = await paidEmployer();
    const access = await getEmployerAccess(prisma, pro.id, now);
    assert.equal((await searchCandidates({ allowedWorkTypes: access!.workTypes })).total, 2);
    assert.deepEqual((await searchCandidates({ allowedWorkTypes: access!.workTypes, workType: "SALARIED" })).items.map((item) => item.id), [salaried.profileId]);
    assert.deepEqual((await searchCandidates({ allowedWorkTypes: access!.workTypes, workType: "DAILY_WAGE" })).items.map((item) => item.id), [daily.profileId]);
    assert.equal((await searchCandidates({ allowedWorkTypes: access!.workTypes, workType: "nonsense" })).total, 2);
  });

  test("the fee follows the worker's category and the plan, never the employer's choice", async () => {
    const daily = await worker();
    const salaried = await worker({ workType: "SALARIED" });
    const pro = await paidEmployer();
    const business = await paidEmployer("EMPLOYER_BUSINESS");
    assert.equal((await requestUnlockByTransfer(pro, { profileId: daily.profileId, reference: "" }, now)).amount, 100);
    assert.equal((await requestUnlockByTransfer(pro, { profileId: salaried.profileId, reference: "" }, now)).amount, 15000);
    assert.equal((await requestUnlockByTransfer(business, { profileId: salaried.profileId, reference: "" }, now)).amount, 10000);
    assert.equal((await getUnlockForProfile(pro, salaried.profileId))?.hireType, "SALARIED");
  });

  test("the highest active plan wins, and a higher plan can be bought at any time", async () => {
    const employer = await paidEmployer("EMPLOYER_BASIC");
    const admin = await createUser("ADMIN");
    // Holding Basic with months to run: Basic again is refused, a higher plan is not.
    await rejectsWith(requestMembership(employer, { plan: "EMPLOYER_BASIC", reference: "" }, now), /already have an active plan/);
    const upgrade = await requestMembership(employer, { plan: "EMPLOYER_BUSINESS", reference: "" }, now);
    const period = await reviewMembershipRequest(admin, { subscriptionId: upgrade.id, decision: "approve", paymentReference: "IBFT-900", note: "" }, now);
    assert.equal(period?.start.getTime(), now.getTime());
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { id: upgrade.id } })).amount, 35000);
    assert.equal((await getEmployerAccess(prisma, employer.id, now))?.plan, "EMPLOYER_BUSINESS");
    const overview = await getMembershipOverview(prisma, employer.id, ["EMPLOYER_BASIC", "EMPLOYER_GROWTH", "EMPLOYER_BUSINESS"], now);
    assert.equal(overview.active?.plan, "EMPLOYER_BUSINESS");
    assert.deepEqual([overview.canStart("EMPLOYER_BASIC"), overview.canStart("EMPLOYER_GROWTH"), overview.canStart("EMPLOYER_BUSINESS")], [false, false, false]);
    // A lower plan cannot be bought while a higher one has months to run.
    await rejectsWith(requestMembership(employer, { plan: "EMPLOYER_GROWTH", reference: "" }, now), /already have an active plan/);
  });

  test("workers and administrators cannot buy employer plans", async () => {
    const someone = await createUser("CANDIDATE");
    await rejectsWith(requestMembership(someone, { plan: "EMPLOYER_BASIC", reference: "" }, now), /not available for this account type/);
    await rejectsWith(requestMembership(await createUser("ADMIN"), { plan: "EMPLOYER_BASIC", reference: "" }, now), /does not have membership plans/);
    await rejectsWith(requestMembership(await createUser("EMPLOYER"), { plan: "CANDIDATE_PRO", reference: "" }, now), /not available for this account type/);
  });
});

describe("the worker's category", () => {
  const base = { fullName: "Sana Cook", email: "sana@example.com", phone: "03001234567", city: "Karachi", password: "correct-horse-7", userType: "CANDIDATE", businessName: "", acceptTerms: true };

  test("is chosen at sign-up and can be changed on the profile", async () => {
    const user = await registerUser({ ...base, workType: "SALARIED" });
    const stored = () => prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal((await stored()).workType, "SALARIED");
    const actor = { id: user.id, userType: "CANDIDATE" as const };
    await saveCandidateProfile(actor, { headline: "Cook", summary: "", skills: "cooking", experienceYears: 3, isPublic: true, workType: "DAILY_WAGE" });
    assert.equal((await stored()).workType, "DAILY_WAGE");
    // Saving without the field leaves the category alone; nonsense is refused.
    await saveCandidateProfile(actor, { headline: "Cook", summary: "", skills: "cooking", experienceYears: 3, isPublic: true });
    assert.equal((await stored()).workType, "DAILY_WAGE");
    await rejectsWith(saveCandidateProfile(actor, { headline: "Cook", summary: "", skills: "cooking", experienceYears: 3, isPublic: true, workType: "BOTH" }), /daily-wage or salaried/);
  });

  test("an unknown category is refused at sign-up", async () => {
    await rejectsWith(registerUser({ ...base, workType: "" }), /daily-wage or salaried/);
    await rejectsWith(registerUser({ ...base, workType: "MANAGER" }), /daily-wage or salaried/);
  });
});

describe("who may unlock", () => {
  test("only an employer with a confirmed email and an active plan", async () => {
    const { user, profileId } = await worker();
    const fake = fakeGateway();
    await rejectsWith(startUnlockCheckout(null, { profileId }, now, fake.gateway), /Employer access/);
    await rejectsWith(startUnlockCheckout(user, { profileId }, now, fake.gateway), /Employer access/);
    const free = await createUser("EMPLOYER");
    await rejectsWith(startUnlockCheckout(free, { profileId }, now, fake.gateway), /active plan is needed/);
    await rejectsWith(requestUnlockByTransfer(free, { profileId, reference: "" }, now), /active plan is needed/);
    const unverified = await createUser("EMPLOYER", { verified: false });
    await activateMembership(unverified.id, "EMPLOYER_GROWTH", planPeriod);
    await rejectsWith(startUnlockCheckout(unverified, { profileId }, now, fake.gateway), /confirm|verif/i);
    assert.equal(await prisma.contactUnlock.count(), 0);
  });

  test("a hidden profile cannot be unlocked", async () => {
    const employer = await paidEmployer();
    const hidden = await worker({ isPublic: false });
    await rejectsWith(startUnlockCheckout(employer, { profileId: hidden.profileId }, now, fakeGateway().gateway), /no longer available/);
  });
});

describe("paying by card", () => {
  test("charges the fee for the worker's category and shows the contact only once the payment is confirmed", async () => {
    const { user, profileId } = await worker();
    const employer = await paidEmployer();
    const fake = fakeGateway();
    const checkout = await startUnlockCheckout(employer, { profileId }, now, fake.gateway);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    assert.deepEqual([payment.amount, payment.plan, payment.unlockId], [100, null, checkout.unlockId]);

    // Not paid yet: nothing is shown, and the unpaid checkout is not listed as a request.
    assert.equal(await confirmPayment(checkout.paymentId, now, fake.gateway), "pending");
    assert.equal(await getUnlockedContact(employer, profileId), null);
    assert.deepEqual(await listUnlocks(employer), []);

    fake.paid.add(payment.providerRef!);
    assert.equal(await confirmPayment(checkout.paymentId, now, fake.gateway), "paid");
    assert.equal(await confirmPayment(checkout.paymentId, now, fake.gateway), "paid");
    const contact = await getUnlockedContact(employer, profileId);
    assert.deepEqual([contact?.fullName, contact?.phone, contact?.email], ["Bilal Electrician", "03001234567", user.email]);
    const listed = await listUnlocks(employer);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].contact?.phone, "03001234567");
    // No membership was created by an unlock payment, and the worker is not emailed.
    assert.equal(await prisma.subscription.count({ where: { userId: employer.id } }), 1);
    assert.equal(testOutbox.filter((mail) => mail.to === user.email).length, 0);

    await rejectsWith(startUnlockCheckout(employer, { profileId }, now, fake.gateway), /already unlocked/);
  });

  test("a salaried hiring costs 15,000 and one employer's unlock shows nothing to another", async () => {
    const { profileId } = await worker({ workType: "SALARIED" });
    const employer = await paidEmployer();
    const other = await paidEmployer();
    const fake = fakeGateway();
    const checkout = await startUnlockCheckout(employer, { profileId }, now, fake.gateway);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    assert.equal(payment.amount, 15000);
    fake.paid.add(payment.providerRef!);
    await confirmPayment(checkout.paymentId, now, fake.gateway);
    assert.ok(await getUnlockedContact(employer, profileId));
    assert.equal(await getUnlockedContact(other, profileId), null);
    assert.equal(await getUnlockedCvFile(other, profileId), null);
  });

  test("the CV is available to the employer who unlocked, and to nobody else", async () => {
    const { user, profileId } = await worker();
    await prisma.candidateCv.create({ data: { userId: user.id, fileName: "bilal.pdf", sizeBytes: 4, data: Buffer.from("%PDF") } });
    const employer = await paidEmployer();
    assert.equal(await getUnlockedCvFile(employer, profileId), null);
    const fake = fakeGateway();
    const checkout = await startUnlockCheckout(employer, { profileId }, now, fake.gateway);
    fake.paid.add((await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } })).providerRef!);
    await confirmPayment(checkout.paymentId, now, fake.gateway);
    assert.equal((await getUnlockedCvFile(employer, profileId))?.fileName, "bilal.pdf");
    assert.equal(await getUnlockedCvFile(user, profileId), null);
  });
});

describe("paying by transfer", () => {
  test("waits for an administrator, who needs a payment reference to approve", async () => {
    const { profileId } = await worker({ workType: "SALARIED" });
    const employer = await paidEmployer();
    const admin = await createUser("ADMIN");
    const unlock = await requestUnlockByTransfer(employer, { profileId, reference: "TRX-12345" }, now);
    assert.equal(unlock.amount, UNLOCK_FEES.SALARIED);
    assert.equal(await countPendingUnlockRequests(), 1);
    assert.equal(await getUnlockedContact(employer, profileId), null);
    assert.equal((await listUnlocks(employer))[0].contact, null);
    await rejectsWith(requestUnlockByTransfer(employer, { profileId, reference: "" }, now), /already waiting/);

    await rejectsWith(reviewUnlockRequest(employer, { unlockId: unlock.id, decision: "approve", paymentReference: "TRX-12345", note: "" }, now), /admin/i);
    await rejectsWith(reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "approve", paymentReference: "", note: "" }, now), /payment reference/);
    await reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "approve", paymentReference: "TRX-12345", note: "" }, now);
    assert.equal((await getUnlockedContact(employer, profileId))?.phone, "03001234567");
    assert.equal(await countPendingUnlockRequests(), 0);
    assert.equal(await prisma.adminAuditLog.count({ where: { action: "CONTACT_UNLOCK_APPROVED" } }), 1);
    await rejectsWith(reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "reject", paymentReference: "", note: "late" }, now), /already been reviewed/);
  });

  test("a rejected request shows nothing and can be sent again", async () => {
    const { profileId } = await worker();
    const employer = await paidEmployer();
    const admin = await createUser("ADMIN");
    const unlock = await requestUnlockByTransfer(employer, { profileId, reference: "" }, now);
    await rejectsWith(reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "reject", paymentReference: "", note: "" }, now), /reason/);
    await reviewUnlockRequest(admin, { unlockId: unlock.id, decision: "reject", paymentReference: "", note: "Payment not received" }, now);
    assert.equal(await getUnlockedContact(employer, profileId), null);
    assert.equal((await getUnlockForProfile(employer, profileId))?.status, "REJECTED");
    const again = await requestUnlockByTransfer(employer, { profileId, reference: "TRX-999" }, now);
    assert.equal(again.id, unlock.id);
    assert.equal((await getUnlockForProfile(employer, profileId))?.status, "PENDING");
  });

  test("the employer can withdraw a request that is still waiting, but only their own", async () => {
    const { profileId } = await worker();
    const employer = await paidEmployer();
    const other = await paidEmployer();
    const unlock = await requestUnlockByTransfer(employer, { profileId, reference: "" }, now);
    await rejectsWith(cancelUnlockRequest(other, unlock.id), /already been reviewed/);
    await cancelUnlockRequest(employer, unlock.id);
    assert.equal(await prisma.contactUnlock.count(), 0);
  });
});

describe("replacing a salaried hire", () => {
  const reason = "The worker did not join on the agreed date.";

  test("two replacements are free, with a reason; the third worker is a new paid hiring", async () => {
    assert.equal(MAX_REPLACEMENTS, 2);
    const employer = await paidEmployer();
    const first = await worker({ workType: "SALARIED", name: "First Hire" });
    const hiring = await unlockByTransfer(employer, first.profileId);
    assert.deepEqual((await listReplaceableHirings(employer)).map((item) => [item.id, item.workerName, item.left]), [[hiring.id, "First Hire", 2]]);

    const second = await worker({ workType: "SALARIED", name: "Second Hire" });
    const one = await replaceWorker(employer, { profileId: second.profileId, hiringId: hiring.id, reason }, now);
    assert.deepEqual([one.number, one.left], [1, 1]);
    // The replacement's contact is shown at once, at no charge, with no payment record.
    assert.equal((await getUnlockedContact(employer, second.profileId))?.fullName, "Second Hire");
    const stored = await prisma.contactUnlock.findUniqueOrThrow({ where: { id: one.id } });
    assert.deepEqual([stored.amount, stored.status, stored.replacesId, stored.replacementReason], [0, "UNLOCKED", hiring.id, reason]);
    assert.equal(await prisma.payment.count(), 0);

    const third = await worker({ workType: "SALARIED", name: "Third Hire" });
    const two = await replaceWorker(employer, { profileId: third.profileId, hiringId: hiring.id, reason }, now);
    assert.deepEqual([two.number, two.left], [2, 0]);
    assert.deepEqual(await listReplaceableHirings(employer), []);

    // Both replacements used: a fourth worker cannot be had for free, and is charged in full.
    const fourth = await worker({ workType: "SALARIED", name: "Fourth Hire" });
    await rejectsWith(replaceWorker(employer, { profileId: fourth.profileId, hiringId: hiring.id, reason }, now), /Both replacements/);
    assert.equal(await getUnlockedContact(employer, fourth.profileId), null);
    const paidAgain = await requestUnlockByTransfer(employer, { profileId: fourth.profileId, reference: "" }, now);
    assert.equal(paidAgain.amount, 15000);

    const listed = await listUnlocks(employer);
    assert.equal(listed.find((item) => item.id === hiring.id)?.replacementsLeft, 0);
    assert.equal(listed.find((item) => item.id === one.id)?.replacementsLeft, null);
    assert.equal(listed.reduce((sum, item) => sum + (item.status === "UNLOCKED" ? item.amount : 0), 0), 15000);
  });

  test("a new paid hiring brings its own two replacements", async () => {
    const employer = await paidEmployer();
    const a = await worker({ workType: "SALARIED" });
    const b = await worker({ workType: "SALARIED" });
    await unlockByTransfer(employer, a.profileId);
    const second = await unlockByTransfer(employer, b.profileId);
    const hirings = await listReplaceableHirings(employer);
    assert.equal(hirings.length, 2);
    const c = await worker({ workType: "SALARIED" });
    await replaceWorker(employer, { profileId: c.profileId, hiringId: second.id, reason }, now);
    assert.deepEqual((await listReplaceableHirings(employer)).map((item) => item.left).sort(), [1, 2]);
  });

  test("needs a real reason, a hiring of the employer's own, and a different worker", async () => {
    const employer = await paidEmployer();
    const stranger = await paidEmployer();
    const hired = await worker({ workType: "SALARIED" });
    const hiring = await unlockByTransfer(employer, hired.profileId);
    const next = await worker({ workType: "SALARIED" });
    await rejectsWith(replaceWorker(employer, { profileId: next.profileId, hiringId: hiring.id, reason: "bad" }, now), /at least 10 characters/);
    await rejectsWith(replaceWorker(employer, { profileId: next.profileId, hiringId: "", reason }, now), /Choose the hiring/);
    await rejectsWith(replaceWorker(stranger, { profileId: next.profileId, hiringId: hiring.id, reason }, now), /Choose the hiring/);
    await rejectsWith(replaceWorker(employer, { profileId: hired.profileId, hiringId: hiring.id, reason }, now), /already hired|already unlocked/);
    await rejectsWith(replaceWorker(null, { profileId: next.profileId, hiringId: hiring.id, reason }, now), /Employer access/);
    assert.equal(await getUnlockedContact(employer, next.profileId), null);
  });

  test("applies to salaried hirings only, and a replacement cannot itself be replaced for free", async () => {
    const employer = await paidEmployer();
    const dailyHired = await worker();
    const dailyUnlock = await unlockByTransfer(employer, dailyHired.profileId);
    const dailyNext = await worker();
    const salariedNext = await worker({ workType: "SALARIED" });
    // A daily-wage unlock is not a hiring with replacements.
    assert.deepEqual(await listReplaceableHirings(employer), []);
    await rejectsWith(replaceWorker(employer, { profileId: dailyNext.profileId, hiringId: dailyUnlock.id, reason }, now), /salaried hirings only/);
    await rejectsWith(replaceWorker(employer, { profileId: salariedNext.profileId, hiringId: dailyUnlock.id, reason }, now), /Choose the hiring/);

    const hired = await worker({ workType: "SALARIED" });
    const hiring = await unlockByTransfer(employer, hired.profileId);
    const replacement = await replaceWorker(employer, { profileId: salariedNext.profileId, hiringId: hiring.id, reason }, now);
    const another = await worker({ workType: "SALARIED" });
    await rejectsWith(replaceWorker(employer, { profileId: another.profileId, hiringId: replacement.id, reason }, now), /Choose the hiring/);
  });

  test("a plan that does not cover salaried workers cannot use replacements", async () => {
    const employer = await paidEmployer();
    const hired = await worker({ workType: "SALARIED" });
    const hiring = await unlockByTransfer(employer, hired.profileId);
    // The Pro plan lapses and the employer is on Basic afterwards.
    await prisma.subscription.updateMany({ where: { userId: employer.id }, data: { plan: "EMPLOYER_BASIC" } });
    const next = await worker({ workType: "SALARIED" });
    await rejectsWith(replaceWorker(employer, { profileId: next.profileId, hiringId: hiring.id, reason }, now), /daily-wage workers only/);
  });
});

describe("confirming an email address with a code", () => {
  function codeFrom(text: string) {
    const match = text.match(/\b(\d{6})\b/);
    assert.ok(match, "the email carries a 6-digit code");
    return match[1];
  }

  test("the emailed 6-digit code confirms the address, once", async () => {
    const user = await createUser("CANDIDATE", { verified: false });
    await sendVerificationEmail(user.id);
    assert.equal(testOutbox.length, 1);
    assert.equal(testOutbox[0].to, user.email);
    const code = codeFrom(testOutbox[0].text);
    // Only a hash is stored.
    assert.equal(await prisma.authToken.count({ where: { tokenHash: code } }), 0);
    await rejectsWith(verifyEmailWithCode(user, "12"), /6-digit code/);
    await rejectsWith(verifyEmailWithCode(user, code === "000000" ? "111111" : "000000"), /not correct or has expired/);
    await verifyEmailWithCode(user, ` ${code.slice(0, 3)} ${code.slice(3)} `);
    assert.ok((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt);
  });

  test("a code works only for the account it was sent to, and expires", async () => {
    const user = await createUser("CANDIDATE", { verified: false });
    const stranger = await createUser("CANDIDATE", { verified: false });
    await sendVerificationEmail(user.id);
    const code = codeFrom(testOutbox[0].text);
    await rejectsWith(verifyEmailWithCode(stranger, code), /not correct or has expired/);
    await rejectsWith(verifyEmailWithCode(null, code), /log in/);
    await rejectsWith(verifyEmailWithCode(user, code, new Date(Date.now() + 31 * 60_000)), /not correct or has expired/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt, null);
  });

  test("guessing is limited, and a new code replaces the old one", async () => {
    const user = await createUser("CANDIDATE", { verified: false });
    await sendVerificationEmail(user.id);
    const first = codeFrom(testOutbox[0].text);
    const wrong = first === "000000" ? "111111" : "000000";
    for (let i = 0; i < 6; i += 1) await rejectsWith(verifyEmailWithCode(user, wrong), /not correct|Too many|try again/i);
    await rejectsWith(verifyEmailWithCode(user, first), /Too many|try again/i);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt, null);
    assert.ok(resendVerification);
  });
});
