import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { getNavBadges } from "../lib/nav-badges";
import { exportAccountData, updateAccountDetails } from "../lib/services/accounts";
import { getSearchableCandidate, getWorkerSignals, searchCandidates } from "../lib/services/candidates";
import { saveCandidateProfile, saveEmployerProfile } from "../lib/services/profiles";
import {
  getOwnVerificationFile, getVerificationFileForAdmin, getVerificationForAdmin, getVerificationSummary, listMyVerifications, listVerificationRequests,
  purgeVerificationDocuments, reviewVerification, submitVerification, withdrawVerification,
} from "../lib/services/verification";
import { addDays } from "../lib/time";
import { createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode("%PDF-1.4 certificate");
const GIF = new TextEncoder().encode("GIF89a not allowed");
const CNIC = "35202-1234567-1";
const identityFiles = () => [
  { role: "CNIC_FRONT", fileName: "front.jpg", bytes: JPEG },
  { role: "CNIC_BACK", fileName: "back.jpg", bytes: JPEG },
  { role: "SELFIE", fileName: "me.jpg", bytes: JPEG },
];

async function worker(name = "Worker One") {
  const user = await createUser("CANDIDATE", { fullName: name });
  await saveCandidateProfile(user, { headline: "Electrician", summary: "", skills: "wiring", experienceYears: 4, isPublic: true });
  const profile = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } });
  return { user, profile };
}

describe("worker identity verification", () => {
  test("needs the CNIC number, both sides of the card and a photo; other file types are refused", async () => {
    const { user } = await worker();
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: "123", files: identityFiles() }), /13-digit CNIC/);
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles().slice(0, 1) }), /front and of the back/);
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles().slice(0, 2) }), /photo of yourself/);
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: [...identityFiles().slice(0, 2), { role: "SELFIE", fileName: "me.gif", bytes: GIF }] }), /JPEG, PNG or WebP/);
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: [...identityFiles().slice(0, 2), { role: "SELFIE", fileName: "me.pdf", bytes: PDF }] }), /must be an image/);
    await rejectsWith(submitVerification(null, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }), /log in/);
    assert.equal(await prisma.verificationRequest.count(), 0);
  });

  test("an unconfirmed email address cannot ask for a verification", async () => {
    const user = await createUser("CANDIDATE", { verified: false });
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }), /email/i);
  });

  test("uploading documents does not make a worker verified; only an administrator's confirmed approval does", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    const request = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    assert.equal(request.status, "PENDING");
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, []);
    assert.equal((await searchCandidates({ verified: ["IDENTITY"] })).total, 0);
    assert.deepEqual(await getNavBadges(admin), { "/admin/verifications": 1 });

    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }), /waiting for review/);
    await rejectsWith(reviewVerification(admin, { requestId: request.id, decision: "approve", note: "" }), /carried out the check yourself/);
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, []);

    assert.equal(await reviewVerification(admin, { requestId: request.id, decision: "start", note: "" }), "UNDER_REVIEW");
    await rejectsWith(withdrawVerification(user, request.id), /already being reviewed/);
    assert.equal(await reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true }), "VERIFIED");
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, ["IDENTITY"]);
    assert.equal((await searchCandidates({ verified: ["IDENTITY"] })).total, 1);
    assert.equal((await searchCandidates({ verified: ["IDENTITY", "SKILL"] })).total, 0);
    await rejectsWith(submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }), /already verified/);
    await rejectsWith(reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true }), /already been decided/);

    // The worker is told in the app and by email, and the review is in the audit log.
    const notices = await prisma.notification.findMany({ where: { userId: user.id } });
    assert.equal(notices.length, 1);
    assert.match(notices[0].title, /identity verification was approved/);
    assert.deepEqual(testOutbox.map((mail) => mail.to), [user.email]);
    const audit = (await prisma.adminAuditLog.findMany({ orderBy: { createdAt: "asc" } })).map((entry) => entry.action);
    assert.deepEqual(audit, ["VERIFICATION_REVIEW_STARTED", "VERIFICATION_APPROVED"]);
    assert.deepEqual(await getNavBadges(admin), {});
  });

  test("the CNIC is stored encrypted and never reaches employers, search results or the account export", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    const request = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    await reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true });
    const digits = CNIC.replace(/-/g, "");

    const stored = await prisma.verificationRequest.findUniqueOrThrow({ where: { id: request.id } });
    assert.ok(stored.cnicEncrypted && !stored.cnicEncrypted.includes(digits) && !stored.cnicEncrypted.includes("1234567"));
    assert.ok(stored.cnicHash && !stored.cnicHash.includes(digits));

    const publicViews = JSON.stringify([await searchCandidates({}), await getSearchableCandidate(profile.id), [...(await getWorkerSignals([profile.id])).entries()]]);
    assert.ok(!publicViews.includes(digits) && !publicViews.includes("1234567") && !/cnic/i.test(publicViews));
    const exported = JSON.stringify(await exportAccountData(user));
    assert.ok(!exported.includes(digits) && !exported.includes(stored.cnicEncrypted));

    // The owner sees it masked; only the reviewing administrator sees the number.
    const [mine] = await listMyVerifications(user);
    assert.ok(mine.cnicMasked && !mine.cnicMasked.includes("1234567") && !("cnicEncrypted" in mine));
    assert.equal((await getVerificationForAdmin(admin, request.id))?.cnic, CNIC);
  });

  test("verification documents open only for their owner and for administrators, and admin views are audited", async () => {
    const { user } = await worker();
    const other = await createUser("CANDIDATE");
    const employer = await createUser("EMPLOYER");
    const admin = await createUser("ADMIN");
    const request = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    const [document] = await prisma.verificationDocument.findMany({ where: { requestId: request.id }, select: { id: true } });

    assert.ok(await getOwnVerificationFile(user, document.id));
    assert.equal(await getOwnVerificationFile(other, document.id), null);
    assert.equal(await getOwnVerificationFile(employer, document.id), null);
    assert.equal(await getOwnVerificationFile(null, document.id), null);
    for (const actor of [user, other, employer, null]) assert.equal(await getVerificationFileForAdmin(actor, document.id), null);
    assert.equal(await prisma.adminAuditLog.count(), 0);
    assert.ok(await getVerificationFileForAdmin(admin, document.id));
    assert.equal(await prisma.adminAuditLog.count({ where: { action: "VERIFICATION_DOCUMENT_VIEWED", targetId: document.id } }), 1);

    for (const actor of [user, employer, null]) {
      await rejectsWith(listVerificationRequests(actor), /Admin access required/);
      await rejectsWith(getVerificationForAdmin(actor, request.id), /Admin access required/);
      await rejectsWith(reviewVerification(actor, { requestId: request.id, decision: "approve", note: "", confirmed: true }), /Admin access required/);
    }
    assert.equal((await prisma.verificationRequest.findUniqueOrThrow({ where: { id: request.id } })).status, "PENDING");
    await rejectsWith(withdrawVerification(other, request.id), /already being reviewed or has been decided/);
    await withdrawVerification(user, request.id);
    assert.equal(await prisma.verificationDocument.count(), 0);
  });

  test("a rejection needs a reason, is shown to the worker, and can be followed by a new request", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    const first = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    await rejectsWith(reviewVerification(admin, { requestId: first.id, decision: "reject", note: "" }), /Give the reason/);
    assert.equal(await reviewVerification(admin, { requestId: first.id, decision: "reject", note: "The photo is too dark to compare." }), "REJECTED");
    const [summary] = await getVerificationSummary(user.id, ["IDENTITY"]);
    assert.deepEqual([summary.state, summary.reviewNote], ["REJECTED", "The photo is too dark to compare."]);
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, []);

    const second = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    assert.notEqual(second.id, first.id);
    assert.deepEqual((await listMyVerifications(user)).map((row) => row.status).sort(), ["PENDING", "REJECTED"]);
    assert.equal((await getVerificationForAdmin(admin, second.id))?.history.length, 1);
  });

  test("the same CNIC from a second account is pointed out to the reviewer", async () => {
    const first = await worker("First");
    const second = await worker("Second");
    const admin = await createUser("ADMIN");
    await submitVerification(first.user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() });
    const request = await submitVerification(second.user, { kind: "IDENTITY", cnic: "3520212345671", files: identityFiles() });
    const view = await getVerificationForAdmin(admin, request.id);
    assert.deepEqual(view?.sameCnic.map((row) => row.user.email), [first.user.email]);
  });

  test("identity files and the CNIC number are deleted after the retention period; the decision stays", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    const now = new Date();
    const request = await submitVerification(user, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }, now);
    await reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true }, now);
    assert.equal(await purgeVerificationDocuments(addDays(now, 5)), 0);
    assert.equal(await prisma.verificationDocument.count(), 3);
    assert.equal(await purgeVerificationDocuments(addDays(now, 31)), 1);
    assert.equal(await prisma.verificationDocument.count(), 0);
    const stored = await prisma.verificationRequest.findUniqueOrThrow({ where: { id: request.id } });
    assert.deepEqual([stored.status, stored.cnicEncrypted, Boolean(stored.documentsPurgedAt), Boolean(stored.cnicHash)], ["VERIFIED", null, true, true]);
    assert.deepEqual((await getWorkerSignals([profile.id], addDays(now, 31))).get(profile.id)?.verified, ["IDENTITY"]);
  });
});

describe("mobile, skill and experience verification", () => {
  test("a mobile check lapses when the worker changes the number", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    await rejectsWith(submitVerification(user, { kind: "MOBILE", files: [{ role: "SUPPORTING", fileName: "a.pdf", bytes: PDF }] }), /No documents are needed/);
    const request = await submitVerification(user, { kind: "MOBILE" });
    await reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true });
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, ["MOBILE"]);

    await updateAccountDetails(user, { fullName: "Worker One", city: "Karachi", phone: "03001234567" });
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, ["MOBILE"]);
    await updateAccountDetails(user, { fullName: "Worker One", city: "Karachi", phone: "03219876543" });
    assert.deepEqual((await getWorkerSignals([profile.id])).get(profile.id)?.verified, []);
    assert.equal((await getVerificationSummary(user.id, ["MOBILE"]))[0].state, "EXPIRED");
  });

  test("a mobile request for a number that has since changed cannot be approved", async () => {
    const { user } = await worker();
    const admin = await createUser("ADMIN");
    const request = await submitVerification(user, { kind: "MOBILE" });
    await prisma.user.update({ where: { id: user.id }, data: { phone: "03330000000" } });
    await rejectsWith(reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true }), /changed their mobile number/);
  });

  test("skill needs a document, experience a description; an approved skill check expires and can be revoked", async () => {
    const { user, profile } = await worker();
    const admin = await createUser("ADMIN");
    const now = new Date();
    await rejectsWith(submitVerification(user, { kind: "SKILL", statement: "Electrician" }), /Upload the certificate/);
    await rejectsWith(submitVerification(user, { kind: "EXPERIENCE", statement: "short" }), /Describe the experience/);
    await rejectsWith(submitVerification(user, { kind: "SKILL", statement: "Electrician", files: [{ role: "CNIC_FRONT", fileName: "x.jpg", bytes: JPEG }] }), /Upload the certificate|Only supporting documents/);
    const skill = await submitVerification(user, { kind: "SKILL", statement: "DAE Electrical", files: [{ role: "SUPPORTING", fileName: "dae.pdf", bytes: PDF }] }, now);
    const experience = await submitVerification(user, { kind: "EXPERIENCE", statement: "Four years at Ali Electric Works, Karachi. Reference: Mr Ali." }, now);
    await reviewVerification(admin, { requestId: skill.id, decision: "approve", note: "", confirmed: true }, now);
    await reviewVerification(admin, { requestId: experience.id, decision: "approve", note: "", confirmed: true }, now);
    assert.deepEqual((await getWorkerSignals([profile.id], now)).get(profile.id)?.verified.sort(), ["EXPERIENCE", "SKILL"]);
    assert.equal((await searchCandidates({ verified: ["SKILL", "EXPERIENCE"] }, now)).total, 1);

    // Two years on the skill and experience checks no longer count, without any job having run.
    const later = addDays(now, 731);
    assert.deepEqual((await getWorkerSignals([profile.id], later)).get(profile.id)?.verified, []);
    assert.equal((await searchCandidates({ verified: ["SKILL"] }, later)).total, 0);

    await rejectsWith(reviewVerification(admin, { requestId: skill.id, decision: "revoke", note: "" }, now), /Give the reason/);
    assert.equal(await reviewVerification(admin, { requestId: skill.id, decision: "revoke", note: "The institute did not confirm it." }, now), "EXPIRED");
    assert.deepEqual((await getWorkerSignals([profile.id], now)).get(profile.id)?.verified, ["EXPERIENCE"]);
  });
});

describe("employer verification", () => {
  test("each role can ask only for its own checks", async () => {
    const { user } = await worker();
    const employer = await createUser("EMPLOYER");
    const admin = await createUser("ADMIN");
    const details = { employerKind: "INDIVIDUAL", businessName: "Bilal Ahmed", representativeName: "Bilal Ahmed", contactPhone: "03001112223" };
    await rejectsWith(submitVerification(user, { kind: "EMPLOYER", ...details }), /not available for your account/);
    await rejectsWith(submitVerification(employer, { kind: "IDENTITY", cnic: CNIC, files: identityFiles() }), /business verification only/);
    await rejectsWith(submitVerification(admin, { kind: "EMPLOYER", ...details }), /not available for your account/);
  });

  test("an individual needs no registration; a registered business needs its number and a document", async () => {
    const individual = await createUser("EMPLOYER");
    const business = await createUser("EMPLOYER");
    const admin = await createUser("ADMIN");
    const base = { kind: "EMPLOYER", businessName: "Karachi Builders", representativeName: "Sana Khan", representativeRole: "Owner", contactPhone: "0300 1112223" };
    await rejectsWith(submitVerification(individual, { ...base, employerKind: "" }), /individual or as a registered business/);
    await rejectsWith(submitVerification(individual, { ...base, employerKind: "INDIVIDUAL", contactPhone: "abc" }), /contact phone/);
    const first = await submitVerification(individual, { ...base, employerKind: "INDIVIDUAL" });
    assert.equal(first.status, "PENDING");

    await rejectsWith(submitVerification(business, { ...base, employerKind: "REGISTERED_BUSINESS" }), /registration number/);
    await rejectsWith(submitVerification(business, { ...base, employerKind: "REGISTERED_BUSINESS", registrationNumber: "SECP-0012345" }), /registration certificate/);
    const second = await submitVerification(business, { ...base, employerKind: "REGISTERED_BUSINESS", registrationNumber: "SECP-0012345", files: [{ role: "SUPPORTING", fileName: "secp.pdf", bytes: PDF }] });

    // The existing "verified" flag on the employer profile is what an approval sets.
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: business.id } })).verified, false);
    await reviewVerification(admin, { requestId: second.id, decision: "approve", note: "", confirmed: true });
    const profile = await prisma.employerProfile.findUniqueOrThrow({ where: { userId: business.id } });
    assert.deepEqual([profile.verified, profile.employerKind], [true, "REGISTERED_BUSINESS"]);
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: individual.id } })).verified, false);

    // Renaming the business withdraws the check, because it was of the old name.
    await saveEmployerProfile(business, { companyName: "Karachi Builders", industry: "", website: "", description: "Updated description" });
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: business.id } })).verified, true);
    await saveEmployerProfile(business, { companyName: "Another Name Ltd", industry: "", website: "", description: "" });
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: business.id } })).verified, false);
    assert.equal((await getVerificationSummary(business.id, ["EMPLOYER"]))[0].state, "EXPIRED");
  });

  test("revoking an employer verification clears the verified flag", async () => {
    const employer = await createUser("EMPLOYER");
    const admin = await createUser("ADMIN");
    const request = await submitVerification(employer, { kind: "EMPLOYER", employerKind: "INDIVIDUAL", businessName: "Home", representativeName: "Omar Farooq", contactPhone: "03001112223" });
    await reviewVerification(admin, { requestId: request.id, decision: "approve", note: "", confirmed: true });
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: employer.id } })).verified, true);
    await reviewVerification(admin, { requestId: request.id, decision: "revoke", note: "Phone number not reachable." });
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: employer.id } })).verified, false);
  });
});
