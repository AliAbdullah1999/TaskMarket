import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { RATE_LIMITS } from "../lib/rate-limit";
import { authenticate, changePassword, registerUser, updateAccountDetails } from "../lib/services/accounts";
import { getSearchableCandidate, searchCandidates } from "../lib/services/candidates";
import { inviteCandidateToJob } from "../lib/services/invitations";
import { createJobForEmployer } from "../lib/services/jobs";
import { saveCandidateProfile, saveEmployerProfile } from "../lib/services/profiles";
import {
  getEmailVerificationLinkState,
  isPasswordResetTokenValid,
  requestPasswordReset,
  sendVerificationEmail,
  verifyEmailWithToken,
} from "../lib/services/recovery";
import { addDays } from "../lib/time";
import { activateMembership, createJob, createUser, prisma, rejectsWith, resetDb, validJobInput } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const base = {
  fullName: "Hina Raza",
  email: "hina@example.com",
  phone: "",
  city: "Karachi",
  password: "correct-horse-7",
  userType: "CANDIDATE",
  businessName: "",
  acceptTerms: true,
};

function tokenFromEmail(to: string) {
  const token = testOutbox.findLast((item) => item.to === to)?.text.match(/token=([\w-]+)/)?.[1];
  assert.ok(token, `expected an emailed link to ${to}`);
  return token;
}

describe("sign-in lockout under concurrency", () => {
  test("a burst of parallel guesses gets no more attempts than the limit", async () => {
    await registerUser(base);
    const limit = RATE_LIMITS.loginPerAccount.limit;
    const results = await Promise.allSettled(Array.from({ length: limit * 4 }, () => authenticate(base.email, "wrong-pass-1")));
    const messages = results.map((result) => (result.status === "rejected" ? String(result.reason?.message) : "signed in"));
    // Only `limit` guesses reach the password check; the rest are refused before it.
    assert.equal(messages.filter((message) => /Incorrect email or password/.test(message)).length, limit);
    assert.equal(messages.filter((message) => /Too many attempts/.test(message)).length, limit * 3);
    await rejectsWith(authenticate(base.email, base.password), /Too many attempts/);
  });
});

describe("text that ends up in emails", () => {
  test("names cannot carry line breaks or links", async () => {
    await rejectsWith(registerUser({ ...base, fullName: "Hina\n\nYour account is locked" }), /line breaks/);
    await rejectsWith(registerUser({ ...base, fullName: "Hina\u2028Raza" }), /line breaks/);
    await rejectsWith(registerUser({ ...base, fullName: "Visit https://evil.example now" }), /links/);
    await rejectsWith(registerUser({ ...base, fullName: "www.evil.example" }), /links/);
    assert.equal(await prisma.user.count(), 0);
    const user = await registerUser({ ...base, fullName: "Dr. Hina Raza-Khan Jr." });
    await rejectsWith(updateAccountDetails(user, { fullName: "Hina\r\nBcc: someone", city: "Karachi", phone: "" }), /line breaks/);
  });

  test("company names, job titles, headlines and skills are single-line", async () => {
    await rejectsWith(registerUser({ ...base, userType: "EMPLOYER", businessName: "Acme\nTraders" }), /line breaks/);
    const employer = await createUser("EMPLOYER");
    await rejectsWith(createJobForEmployer(employer, validJobInput({ title: "Accountant\nUrgent: reply now" })), /line breaks/);
    await rejectsWith(saveEmployerProfile(employer, { companyName: "Acme\nTraders", industry: "", website: "", description: "" }), /line breaks/);
    await rejectsWith(saveEmployerProfile(employer, { companyName: "Acme Traders", industry: "Retail\nX", website: "", description: "" }), /line breaks/);
    const candidate = await createUser("CANDIDATE");
    const profile = { headline: "Analyst", summary: "Line one\nLine two", skills: "Excel", experienceYears: 2, isPublic: false };
    await rejectsWith(saveCandidateProfile(candidate, { ...profile, headline: "Analyst\nX" }), /line breaks/);
    // Line breaks inside a skill are collapsed to a space; multi-line fields keep theirs.
    await saveCandidateProfile(candidate, { ...profile, skills: "Excel, SQL\nServer" });
    const stored = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: candidate.id } });
    assert.deepEqual(stored.skills, ["Excel", "SQL Server"]);
    assert.equal(stored.summary, "Line one\nLine two");
  });
});

describe("email confirmation", () => {
  test("looking at a confirmation link does not confirm the address", async () => {
    const user = await registerUser(base);
    await sendVerificationEmail(user.id);
    const token = tokenFromEmail(base.email);
    // What a mail scanner or link preview does: it only opens the page.
    assert.equal(await getEmailVerificationLinkState(token), "ready");
    assert.equal(await getEmailVerificationLinkState(token), "ready");
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt, null);
    assert.equal(await verifyEmailWithToken(token), true);
    assert.equal(await getEmailVerificationLinkState(token), "done");
    assert.equal(await getEmailVerificationLinkState("not-a-real-token"), "invalid");
    assert.equal(await getEmailVerificationLinkState(token, addDays(new Date(), 3)), "done");
  });

  test("an expired link is reported as invalid", async () => {
    const user = await registerUser(base);
    await sendVerificationEmail(user.id);
    assert.equal(await getEmailVerificationLinkState(tokenFromEmail(base.email), addDays(new Date(), 3)), "invalid");
  });

  test("unconfirmed accounts are not searchable and cannot be invited", async () => {
    const employer = await createUser("EMPLOYER");
    await activateMembership(employer.id, "EMPLOYER_GROWTH");
    const job = await createJob(employer.id);
    const candidate = await createUser("CANDIDATE", { fullName: "Unconfirmed Person", verified: false });
    const profile = await prisma.candidateProfile.update({ where: { userId: candidate.id }, data: { isPublic: true } });

    assert.equal((await searchCandidates({})).total, 0);
    assert.equal(await getSearchableCandidate(profile.id), null);
    await rejectsWith(inviteCandidateToJob(employer, { profileId: profile.id, jobId: job.id, message: "" }), /no longer available/);
    assert.equal(testOutbox.length, 0);

    await prisma.user.update({ where: { id: candidate.id }, data: { emailVerifiedAt: new Date() } });
    assert.equal((await searchCandidates({})).total, 1);
    await inviteCandidateToJob(employer, { profileId: profile.id, jobId: job.id, message: "" });
    assert.equal(testOutbox.length, 1);
  });
});

describe("password change", () => {
  test("revokes reset links that were already emailed", async () => {
    const user = await registerUser(base);
    await requestPasswordReset(base.email);
    const token = tokenFromEmail(base.email);
    assert.equal(await isPasswordResetTokenValid(token), true);
    await changePassword(user, { currentPassword: base.password, newPassword: "another-good-9" });
    assert.equal(await isPasswordResetTokenValid(token), false);
  });
});
