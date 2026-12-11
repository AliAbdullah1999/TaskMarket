#!/usr/bin/env node
/**
 * End-to-end smoke test against a RUNNING production server (`next start`) that is
 * connected to the seeded *test* database. It drives real HTTP requests, including
 * real Server Action calls, as guests, candidates, employers and an administrator.
 *
 *   E2E_BASE_URL=http://localhost:3100 DATABASE_URL=<test db url> node scripts/e2e-smoke.mjs
 *
 * The script refuses to run unless DATABASE_URL points at a database whose name contains "test".
 */
import { createHash, createHmac } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import pg from "pg";

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-webpack/client.edge");
const root = path.resolve(import.meta.dirname, "..");
const manifest = require(path.join(root, process.env.NEXT_DIST_DIR ?? ".next", "server/server-reference-manifest.json"));

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const DB = process.env.DATABASE_URL ?? "";
if (!/test/i.test(new URL(DB || "postgres://x/none").pathname)) {
  console.error("DATABASE_URL must point at the seeded test database.");
  process.exit(1);
}
const db = new pg.Client({ connectionString: DB.replace(/\?.*$/, "") });
await db.connect();
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
/** Stands in for clicking the emailed confirmation link (emails are not delivered in this environment). */
const confirmEmail = (email) => db.query(`update "User" set "emailVerifiedAt" = now() at time zone 'utc' where email = $1`, [email]);

const actionIds = Object.fromEntries(Object.entries(manifest.node).map(([id, entry]) => [entry.exportedName, id]));
const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `  — ${detail}` : ""}`);
}

async function get(pathname, cookie) {
  const res = await fetch(BASE + pathname, { redirect: "manual", headers: cookie ? { cookie } : {} });
  return { status: res.status, location: res.headers.get("location") ?? "", headers: res.headers, text: await res.text() };
}

/** Calls a server action exactly as the browser does: Next-Action header + React-encoded (prevState, formData). */
let fakeIp = 0;
async function act(pagePath, name, fields, cookie, ip) {
  // Each call comes from its own address unless a test pins one, so rate limits only trigger where a test intends.
  fakeIp += 1;
  const forwardedFor = ip ?? `198.51.100.${fakeIp % 250}`;
  const id = actionIds[name];
  if (!id) throw new Error(`Unknown action ${name}`);
  const form = new FormData();
  // Files (CV uploads) are sent as they are; everything else as text, like a browser form.
  for (const [key, value] of Object.entries(fields)) form.set(key, value instanceof Blob ? value : String(value));
  const body = await encodeReply(name === "logout" ? [form] : [undefined, form]);
  const res = await fetch(BASE + pagePath, {
    method: "POST",
    redirect: "manual",
    headers: { "next-action": id, accept: "text/x-component", origin: BASE, "x-forwarded-for": forwardedFor, ...(cookie ? { cookie } : {}) },
    body,
  });
  const setCookie = res.headers.getSetCookie().find((value) => value.startsWith("tm_session=")) ?? "";
  const pendingCookie = res.headers.getSetCookie().find((value) => value.startsWith("tm_signin=")) ?? "";
  return {
    // Set after a correct password on an account with two-step sign-in. It is not a session.
    pending: pendingCookie && !/tm_signin=;/.test(pendingCookie) ? pendingCookie.split(";")[0] : "",
    status: res.status,
    redirect: res.headers.get("x-action-redirect") ?? "",
    rawCookie: setCookie,
    cookie: setCookie && !/tm_session=;/.test(setCookie) ? setCookie.split(";")[0] : "",
    cleared: /tm_session=;|tm_session=""|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(setCookie),
    text: await res.text(),
  };
}

const expectText = (name, response, pattern) => record(name, pattern.test(response.text), `status ${response.status} redirect ${response.redirect || response.location} body ${response.text.slice(0, 300)}`);
const expectRedirect = (name, response, pattern) => record(name, pattern.test(response.redirect || response.location), `got "${response.redirect || response.location}" (status ${response.status}) ${response.text.slice(0, 200)}`);

const stamp = Date.now();
const job = (title) => ({
  title,
  description: "We are hiring for a full-time role that involves daily reporting, coordination and customer communication.",
  requirements: "Relevant experience preferred.",
  category: "Administration",
  city: "Lahore",
  employmentType: "FULL_TIME",
  workplaceType: "ONSITE",
  salaryMin: "80000",
  salaryMax: "120000",
});

// ---------------------------------------------------------------- Authentication
const signupCandidate = await act("/signup", "signup", { userType: "CANDIDATE", fullName: "E2E Candidate", email: `cand${stamp}@e2e.test`, city: "Karachi", phone: "03001112222", password: "candidate1", acceptTerms: "on" });
expectRedirect("Candidate registration redirects to profile setup", signupCandidate, /^\/profile\?welcome=1/);
const C1 = signupCandidate.cookie;
record("Candidate registration sets a session cookie", Boolean(C1));

const signupEmployer = await act("/signup", "signup", { userType: "EMPLOYER", fullName: "E2E Recruiter", businessName: "E2E Traders", email: `emp${stamp}@e2e.test`, city: "Lahore", phone: "", password: "employer1", acceptTerms: "on" });
expectRedirect("Employer registration redirects to profile setup", signupEmployer, /^\/profile\?welcome=1/);
const E1 = signupEmployer.cookie;

// ---------------------------------------------------------------- Email confirmation gate
record("Unconfirmed members see the confirmation banner", (await get("/dashboard", C1)).text.includes("Confirm your email address"));
expectText("Unconfirmed employers cannot publish a job", await act("/jobs/new", "createJob", job("E2E Unconfirmed Employer Role"), E1), /confirm your email/);
expectText("Confirmation email can be resent", await act("/dashboard", "resendVerificationEmail", {}, C1), /Confirmation email sent/);
record("Invalid confirmation link is rejected", (await get("/verify-email?token=not-a-real-token")).text.includes("Link not valid"));
// A real confirmation link for the candidate: opening it must not confirm anything, pressing the button must.
const linkToken = `e2e-confirm-${stamp}`;
await db.query(
  `insert into "AuthToken" ("id", "userId", "purpose", "tokenHash", "expiresAt")
   select $1, id, 'EMAIL_VERIFICATION'::"AuthTokenPurpose", $2, (now() at time zone 'utc') + interval '1 day' from "User" where email = $3`,
  [`e2e${stamp}`, createHash("sha256").update(linkToken).digest("hex"), `cand${stamp}@e2e.test`],
);
const confirmedAt = async () => (await one(`select "emailVerifiedAt" from "User" where email = $1`, [`cand${stamp}@e2e.test`])).emailVerifiedAt;
record("Opening a confirmation link shows a confirm button", (await get(`/verify-email?token=${linkToken}`)).text.includes("Confirm my email"));
record("Opening a confirmation link does not confirm the address", (await confirmedAt()) === null);
expectRedirect("Pressing the button confirms the address", await act("/verify-email", "confirmEmail", { token: linkToken }), /\/verify-email\?token=/);
record("The address is confirmed after pressing the button", (await confirmedAt()) !== null);
record("A used confirmation link reports success", (await get(`/verify-email?token=${linkToken}`)).text.includes("Email confirmed"));
expectText("A made-up token cannot confirm an address", await act("/verify-email", "confirmEmail", { token: "not-a-real-token" }), /invalid or has expired/);
await confirmEmail(`emp${stamp}@e2e.test`);
record("Banner disappears once the email is confirmed", !(await get("/dashboard", C1)).text.includes("Confirm your email address"));

// ---------------------------------------------------------------- Password reset
record("Forgot-password page renders", (await get("/forgot-password")).status === 200);
record("Login page links to password reset", (await get("/login")).text.includes('href="/forgot-password"'));
expectText("Reset request gives the same answer for unknown emails", await act("/forgot-password", "forgotPassword", { email: `nobody${stamp}@e2e.test` }), /If an account exists/);
expectText("Reset request for a real account gives the same answer", await act("/forgot-password", "forgotPassword", { email: `cand${stamp}@e2e.test` }), /If an account exists/);
record("A reset link is stored only as a hash", (await one(`select count(*)::int as n from "AuthToken" t join "User" u on u.id = t."userId" where u.email = $1 and t.purpose = 'PASSWORD_RESET' and length(t."tokenHash") = 64`, [`cand${stamp}@e2e.test`])).n === 1);
record("Invalid reset link shows an expiry notice", (await get("/reset-password?token=not-a-real-token")).text.includes("invalid or has expired"));
expectText("Invalid reset token cannot change a password", await act("/reset-password", "resetPassword", { token: "not-a-real-token", newPassword: "brand-new-pass-9", confirmPassword: "brand-new-pass-9" }), /invalid or has expired/);

expectText("Duplicate email is rejected", await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Dup", email: `CAND${stamp}@e2e.test`, city: "Karachi", password: "candidate1", acceptTerms: "on" }), /already exists/);
expectText("Signup cannot create an admin", await act("/signup", "signup", { userType: "ADMIN", fullName: "Evil", email: `evil${stamp}@e2e.test`, city: "Karachi", password: "candidate1", acceptTerms: "on" }), /candidate or employer/);
expectText("Invalid credentials are rejected", await act("/login", "login", { email: `cand${stamp}@e2e.test`, password: "wrongpass1" }), /Incorrect email or password/);
const relogin = await act("/login", "login", { email: `cand${stamp}@e2e.test`, password: "candidate1", next: "//evil.com" });
expectRedirect("Login succeeds and ignores an off-site next URL", relogin, /^\/dashboard/);
const adminLogin = await act("/login", "login", { email: "admin@careermarket.pk", password: "password123" });
expectRedirect("Admin can log in", adminLogin, /^\/dashboard/);
const A = adminLogin.cookie;
const E2 = (await act("/login", "login", { email: "hiring@northstar.example", password: "password123" })).cookie;

expectRedirect("Protected page redirects guests to login", await get("/dashboard"), /\/login/);
expectRedirect("Candidates cannot open the admin console", await get("/admin", C1), /\/dashboard/);
expectRedirect("Employers cannot open the admin console", await get("/admin", E1), /\/dashboard/);
expectRedirect("Candidates cannot open candidate search", await get("/candidates", C1), /\/dashboard/);
expectRedirect("Candidates cannot open the job form", await get("/jobs/new", C1), /\/dashboard/);
expectRedirect("Admin dashboard link goes to the console", await get("/dashboard", A), /\/admin/);

// ---------------------------------------------------------------- Candidate profile
expectText("Candidate can save a public profile", await act("/profile", "updateCandidateProfile", { headline: "Operations coordinator", summary: "Organised and detail-focused.", skills: "Excel, Customer Service", experienceYears: "4", isPublic: "on" }, C1), /Candidate profile saved/);
expectText("Employer cannot save a candidate profile", await act("/profile", "updateCandidateProfile", { headline: "x", summary: "", skills: "", experienceYears: "", isPublic: "on" }, E1), /Candidate access required/);
const signupPrivate = await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Private Person", email: `private${stamp}@e2e.test`, city: "Lahore", password: "private123", acceptTerms: "on" });
const C2 = signupPrivate.cookie;
await confirmEmail(`private${stamp}@e2e.test`);
await act("/profile", "updateCandidateProfile", { headline: "Hidden accountant", summary: "", skills: "Accounting", experienceYears: "6" }, C2);

// ---------------------------------------------------------------- Employer jobs, free limit
const firstJob = await act("/jobs/new", "createJob", job("E2E Office Coordinator 1"), E1);
expectRedirect("Employer can publish a job", firstJob, /^\/jobs\/[a-z0-9]+\?notice=published/);
const jobIds = [firstJob.redirect.match(/\/jobs\/([a-z0-9]+)/)?.[1]];
expectText("Free employer is limited to 1 active job", await act("/jobs/new", "createJob", job("E2E Office Coordinator 2"), E1), /allows 1 active job/);
expectText("Salary range is validated", await act("/jobs/new", "createJob", { ...job("E2E Bad Salary Role"), salaryMin: "200000", salaryMax: "100000" }, E2), /Minimum salary cannot exceed/);
expectText("Candidate search is blocked without Growth", await get("/candidates", E1), /Included with/);

// ---------------------------------------------------------------- Membership request + approval
expectText("Employer can request Growth with a reference", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_GROWTH", reference: "IBFT-E2E-001" }, E1), /Request submitted/);
expectText("Conflicting second request is rejected", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_GROWTH", reference: "" }, E1), /awaiting review/);
expectText("Employer cannot request the candidate plan", await act("/pricing", "requestSubscription", { plan: "CANDIDATE_PRO", reference: "" }, E2), /not available/);
expectText("Pending request does not unlock candidate search", await get("/candidates", E1), /Included with/);
const e1User = await one(`select id from "User" where email = $1`, [`emp${stamp}@e2e.test`]);
const e1Request = await one(`select id from "Subscription" where "userId" = $1 and status = 'REQUESTED'`, [e1User.id]);
expectText("Non-admin cannot approve a membership", await act("/admin", "reviewSubscription", { subscriptionId: e1Request.id, decision: "approve", paymentReference: "FAKE-123" }, E1), /Admin access required/);
expectText("Admin can approve a membership", await act("/admin", "reviewSubscription", { subscriptionId: e1Request.id, decision: "approve", paymentReference: "IBFT-E2E-001", note: "" }, A), /Membership activated for 30 days/);
const approved = await one(`select status, "reviewedById", "currentPeriodEnd" - "currentPeriodStart" as length from "Subscription" where id = $1`, [e1Request.id]);
record("Approved membership is ACTIVE for 30 days with reviewer recorded", approved.status === "ACTIVE" && Boolean(approved.reviewedById) && approved.length.days === 30, JSON.stringify(approved));
expectText("Approving twice is rejected", await act("/admin", "reviewSubscription", { subscriptionId: e1Request.id, decision: "approve", paymentReference: "IBFT-E2E-001" }, A), /already been reviewed/);

// ---------------------------------------------------------------- Billing and receipts
const billingPage = await get("/billing", E1);
record("The billing page shows the paid period, its amount and a receipt", billingPage.status === 200 && billingPage.text.includes("PKR 9,999") && billingPage.text.includes("IBFT-E2E-001") && billingPage.text.includes(`/billing/receipts/${e1Request.id}`));
const receiptPage = await get(`/billing/receipts/${e1Request.id}`, E1);
record("The member can open their receipt", receiptPage.status === 200 && /data-receipt="R-[0-9]{6}-[A-Z0-9]{8}"/.test(receiptPage.text) && receiptPage.text.includes("E2E Traders") && receiptPage.text.includes("PKR 9,999"));
record("An administrator can open a member's receipt", (await get(`/billing/receipts/${e1Request.id}`, A)).status === 200);
record("Other members cannot open the receipt", (await get(`/billing/receipts/${e1Request.id}`, E2)).status === 404 && (await get(`/billing/receipts/${e1Request.id}`, C1)).status === 404);
expectRedirect("Guests are sent to login from a receipt", await get(`/billing/receipts/${e1Request.id}`), /\/login/);
record("A member with no payments sees an empty billing history", (await get("/billing", C1)).text.includes("No payments yet"));
expectRedirect("Administrators have no billing page of their own", await get("/billing", A), /\/dashboard|\/admin/);

// ---------------------------------------------------------------- Growth limits + candidate search
for (let i = 2; i <= 5; i += 1) {
  const created = await act("/jobs/new", "createJob", job(`E2E Office Coordinator ${i}`), E1);
  jobIds.push(created.redirect.match(/\/jobs\/([a-z0-9]+)/)?.[1]);
}
record("Growth employer can hold 5 active jobs", jobIds.filter(Boolean).length === 5, JSON.stringify(jobIds));
expectText("Growth employer is limited to 5 active jobs", await act("/jobs/new", "createJob", job("E2E Office Coordinator 6"), E1), /allows 5 active jobs/);
const search = await get("/candidates?skill=excel", E1);
record("Growth employer can search public candidates by skill", search.status === 200 && search.text.includes("E2E Candidate"), `status ${search.status}`);
record("Candidate search never exposes email or phone", !search.text.includes(`cand${stamp}@e2e.test`) && !search.text.includes("03001112222"));
record("Private profiles do not appear in search", !(await get("/candidates?q=Hidden", E1)).text.includes("Private Person"));
const privateProfile = await one(`select p.id from "CandidateProfile" p join "User" u on u.id = p."userId" where u.email = $1`, [`private${stamp}@e2e.test`]);
record("Private profile page returns 404", (await get(`/candidates/${privateProfile.id}`, E1)).status === 404);

// ---------------------------------------------------------------- Invitations
const publicProfile = await one(`select p.id from "CandidateProfile" p join "User" u on u.id = p."userId" where u.email = $1`, [`cand${stamp}@e2e.test`]);
record("Candidate profile page offers an invitation form", (await get(`/candidates/${publicProfile.id}`, E1)).text.includes("Invite to apply"));
expectText("Growth employer can invite a candidate", await act(`/candidates/${publicProfile.id}`, "inviteCandidate", { profileId: publicProfile.id, jobId: jobIds[3], message: "We liked your profile." }, E1), /Invitation sent/);
expectText("Duplicate invitation is rejected", await act(`/candidates/${publicProfile.id}`, "inviteCandidate", { profileId: publicProfile.id, jobId: jobIds[3], message: "" }, E1), /already invited/);
expectText("Private candidates cannot be invited", await act(`/candidates/${privateProfile.id}`, "inviteCandidate", { profileId: privateProfile.id, jobId: jobIds[3], message: "" }, E1), /no longer available/);
expectText("Employers cannot invite to someone else's job", await act(`/candidates/${publicProfile.id}`, "inviteCandidate", { profileId: publicProfile.id, jobId: jobIds[3], message: "" }, E2), /Employer Growth|your own job/);
const invited = await get("/applications", C1);
record("Candidate sees the invitation and message", invited.text.includes("Invitations to apply") && invited.text.includes("We liked your profile."));
record("Invited candidate sees the invitation on the job page", (await get(`/jobs/${jobIds[3]}`, C1)).text.includes("invited you to apply"));

// ---------------------------------------------------------------- Applications + limits
for (const [index, id] of jobIds.slice(0, 3).entries()) {
  expectText(`Candidate application ${index + 1} of 3 succeeds`, await act(`/jobs/${id}`, "applyToJob", { jobId: id, coverLetter: "I am interested." }, C1), /Application submitted/);
}
expectText("Duplicate application is rejected", await act(`/jobs/${jobIds[0]}`, "applyToJob", { jobId: jobIds[0], coverLetter: "" }, C1), /already applied/);
expectText("Fourth free application this month is rejected", await act(`/jobs/${jobIds[3]}`, "applyToJob", { jobId: jobIds[3], coverLetter: "" }, C1), /all 3 free applications/);
expectText("Employers cannot apply", await act(`/jobs/${jobIds[3]}`, "applyToJob", { jobId: jobIds[3], coverLetter: "" }, E2), /Only candidate accounts/);
const myApps = await get("/applications", C1);
record("Candidate sees their application history", myApps.status === 200 && (myApps.text.match(/E2E Office Coordinator/g) ?? []).length >= 3);

// ---------------------------------------------------------------- Applicant review + ownership
const application = await one(`select a.id from "JobApplication" a join "User" u on u.id = a."candidateId" where u.email = $1 and a."jobId" = $2`, [`cand${stamp}@e2e.test`, jobIds[0]]);
expectText("Another employer cannot update the application", await act(`/jobs/${jobIds[0]}`, "updateApplicationStatus", { applicationId: application.id, status: "REJECTED" }, E2), /Application not found/);
expectText("Owner can shortlist an applicant", await act(`/jobs/${jobIds[0]}`, "updateApplicationStatus", { applicationId: application.id, status: "SHORTLISTED" }, E1), /Application status updated/);
// The full applicant list lives on the applicants page; the job page shows a summary.
const ownerView = await get(`/applications?job=${jobIds[0]}`, E1);
record("Owner sees the applicant, cover letter and contact email", ownerView.text.includes("E2E Candidate") && ownerView.text.includes("I am interested.") && ownerView.text.includes(`cand${stamp}@e2e.test`));
const otherView = await get(`/jobs/${jobIds[0]}`, E2);
record("Other employers do not see applicants", otherView.status === 200 && !otherView.text.includes(`cand${stamp}@e2e.test`));
const candidateStatus = await get("/applications", C1);
record("Candidate sees the updated status", candidateStatus.text.includes("Shortlisted"));
expectText("Another employer cannot edit the job", await act(`/jobs/${jobIds[0]}/edit`, "updateJob", { jobId: jobIds[0], ...job("Hijacked job title here") }, E2), /does not belong/);
record("Another employer gets 404 on the edit page", (await get(`/jobs/${jobIds[0]}/edit`, E2)).status === 404);
expectText("Another employer cannot close the job", await act(`/jobs/${jobIds[0]}`, "closeJob", { jobId: jobIds[0] }, E2), /does not belong/);
expectRedirect("Owner can edit the job", await act(`/jobs/${jobIds[4]}/edit`, "updateJob", { jobId: jobIds[4], ...job("E2E Office Coordinator 5 (edited)") }, E1), /notice=updated/);
expectText("Owner can close the job", await act(`/jobs/${jobIds[4]}`, "closeJob", { jobId: jobIds[4] }, E1), /Job listing closed/);
const signupThird = await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Third Candidate", email: `third${stamp}@e2e.test`, city: "Multan", password: "third1234", acceptTerms: "on" });
await confirmEmail(`third${stamp}@e2e.test`);
expectText("Closed job rejects applications", await act(`/jobs/${jobIds[4]}`, "applyToJob", { jobId: jobIds[4], coverLetter: "" }, signupThird.cookie), /no longer accepting/);
const listing = await get("/jobs?q=E2E+Office", undefined);
record("Closed jobs are excluded from public listings", listing.text.includes("E2E Office Coordinator 1") && !listing.text.includes("Coordinator 5 (edited)"));
const filtered = await get("/jobs?q=E2E+Office&city=Karachi", undefined);
record("Keyword and city filters combine", filtered.status === 200 && !filtered.text.includes("E2E Office Coordinator 1"));

// ---------------------------------------------------------------- Admin account management
const c1User = await one(`select id from "User" where email = $1`, [`cand${stamp}@e2e.test`]);
expectText("Employer cannot suspend accounts", await act("/admin/accounts", "setUserStatus", { userId: c1User.id, status: "SUSPENDED" }, E1), /Admin access required/);
expectText("Admin can suspend an account", await act("/admin/accounts", "setUserStatus", { userId: c1User.id, status: "SUSPENDED" }, A), /Account suspended/);
expectRedirect("Suspended user's existing session stops working", await get("/dashboard", C1), /\/login/);
expectText("Suspended user cannot log in", await act("/login", "login", { email: `cand${stamp}@e2e.test`, password: "candidate1" }), /suspended/);
expectText("Admin can reactivate an account", await act("/admin/accounts", "setUserStatus", { userId: c1User.id, status: "ACTIVE" }, A), /Account reactivated/);
record("Reactivated user can use their session again", (await get("/dashboard", C1)).status === 200);
const audit = await one(`select count(*)::int as n from "AdminAuditLog" where "targetId" in ($1, $2)`, [c1User.id, e1Request.id]);
record("Admin actions are written to the audit log", audit.n >= 3, `found ${audit.n}`);

// ---------------------------------------------------------------- Admin dashboard figures
const adminPage = await get("/admin", A);
const counts = await one(`select
  (select count(*) from "User" where "userType" = 'CANDIDATE')::int as candidates,
  (select count(*) from "User" where "userType" = 'EMPLOYER')::int as employers,
  (select count(*) from "JobApplication")::int as applications`);
record("Admin dashboard shows database-driven figures", adminPage.status === 200 && [counts.candidates, counts.employers, counts.applications].every((n) => adminPage.text.includes(`>${n.toLocaleString()}<`)), JSON.stringify(counts));
record("Admin accounts and membership history pages load", (await get("/admin/accounts?q=E2E", A)).status === 200 && (await get("/admin/memberships", A)).status === 200);

// ---------------------------------------------------------------- Moderation
record("Admin job moderation page loads", (await get("/admin/jobs?q=E2E", A)).text.includes("E2E Office Coordinator 2"));
expectText("Employers cannot remove listings", await act("/admin/jobs", "removeJob", { jobId: jobIds[1], reason: "Trying to remove my rival" }, E2), /Admin access required/);
expectText("Removal needs a reason", await act("/admin/jobs", "removeJob", { jobId: jobIds[1], reason: "" }, A), /reason for removal/);
expectText("Admin can remove a listing", await act("/admin/jobs", "removeJob", { jobId: jobIds[1], reason: "Listing asks candidates for a fee." }, A), /Listing removed/);
record("Removed listing returns 404 to the public", (await get(`/jobs/${jobIds[1]}`)).status === 404);
record("Removed listing is gone from public search", !(await get("/jobs?q=E2E+Office")).text.includes("E2E Office Coordinator 2"));
const ownerRemoved = await get(`/jobs/${jobIds[1]}`, E1);
record("Owner sees why the listing was removed", ownerRemoved.status === 200 && ownerRemoved.text.includes("Listing asks candidates for a fee."));
record("Applicant can still open a removed listing they applied to", (await get(`/jobs/${jobIds[1]}`, C1)).status === 200);
await db.query(`update "User" set status = 'SUSPENDED' where email = $1`, [`emp${stamp}@e2e.test`]);
record("Jobs of a suspended employer are hidden from search", !(await get("/jobs?q=E2E+Office")).text.includes("E2E Office Coordinator 1"));
record("Jobs of a suspended employer return 404 to guests", (await get(`/jobs/${jobIds[3]}`)).status === 404);
await db.query(`update "User" set status = 'ACTIVE' where email = $1`, [`emp${stamp}@e2e.test`]);
record("Jobs return when the employer is reactivated", (await get("/jobs?q=E2E+Office")).text.includes("E2E Office Coordinator 1"));

// ---------------------------------------------------------------- Operations endpoints
const health = await get("/api/health");
record("Health check reports ok", health.status === 200 && /"status":"ok"/.test(health.text));
record("Daily maintenance endpoint rejects callers without the secret", (await get("/api/cron/daily")).status === 401);
const sitemap = await get("/sitemap.xml");
record("Sitemap lists open jobs and omits removed ones", sitemap.status === 200 && sitemap.text.includes(`/jobs/${jobIds[0]}`) && !sitemap.text.includes(`/jobs/${jobIds[1]}`));
record("robots.txt points at the sitemap", /Sitemap: .*\/sitemap\.xml/.test((await get("/robots.txt")).text));

// ---------------------------------------------------------------- Expiry removes benefits
await db.query(`update "Subscription" set "currentPeriodStart" = (now() at time zone 'utc') - interval '31 days', "currentPeriodEnd" = (now() at time zone 'utc') - interval '1 minute' where id = $1`, [e1Request.id]);
expectText("Expired Growth membership loses candidate search", await get("/candidates", E1), /Included with/);
expectText("Expired Growth membership falls back to the free job limit", await act("/jobs/new", "createJob", job("E2E After Expiry Role"), E1), /allows 1 active job/);
await get("/admin", A);
record("Lapsed membership is marked EXPIRED", (await one(`select status from "Subscription" where id = $1`, [e1Request.id])).status === "EXPIRED");

// ---------------------------------------------------------------- Pages, copy, legacy
for (const [label, pathname, cookie] of [
  ["guest home", "/", undefined], ["guest pricing", "/pricing", undefined], ["candidate dashboard", "/dashboard", C1], ["candidate profile", "/profile", C1],
  ["candidate account", "/account", C1], ["candidate pricing", "/pricing", C1], ["employer dashboard", "/dashboard", E1], ["employer manage jobs", "/jobs/manage", E1],
  ["employer applications", "/applications", E1], ["employer pricing", "/pricing", E1], ["employer post job", "/jobs/new", E2],
]) {
  const page = await get(pathname, cookie);
  record(`Page renders: ${label}`, page.status === 200, `status ${page.status} ${page.location}`);
}
record("Pricing does not advertise unimplemented benefits", !/priority placement|Unlimited applications to your vacancies/i.test((await get("/pricing")).text));
expectRedirect("Legacy /tasks redirects to jobs", await get("/tasks"), /\/jobs$/);
expectRedirect("Legacy tasker pages redirect to jobs", await get("/taskers/abc"), /\/jobs$/);
record("Legacy cron endpoint is gone (404)", (await get("/api/cron/auto-release")).status === 404);
record("Legacy FBR report endpoint is gone (404)", (await get("/api/admin/fbr-report", A)).status === 404);
// ---------------------------------------------------------------- Security headers and hardening
const home = await get("/");
const csp = home.headers.get("content-security-policy") ?? "";
const nonce = csp.match(/'nonce-([^']+)'/)?.[1] ?? "";
record("CSP: nonce-based script policy with strict-dynamic", /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp) && !/unsafe-eval/.test(csp), csp);
record("CSP: blocks framing, plugins and foreign form posts", ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"].every((part) => csp.includes(part)), csp);
record("CSP: every script tag on the page carries the nonce", nonce.length > 10 && [...home.text.matchAll(/<script\b[^>]*>/g)].every((tag) => tag[0].includes(`nonce="${nonce}"`)));
record("CSP: nonce is different on every request", nonce !== ((await get("/")).headers.get("content-security-policy") ?? "").match(/'nonce-([^']+)'/)?.[1]);
record("Header: X-Content-Type-Options nosniff", home.headers.get("x-content-type-options") === "nosniff");
record("Header: X-Frame-Options DENY", home.headers.get("x-frame-options") === "DENY");
record("Header: Referrer-Policy", home.headers.get("referrer-policy") === "strict-origin-when-cross-origin");
record("Header: Permissions-Policy disables device features", /camera=\(\)/.test(home.headers.get("permissions-policy") ?? ""));
record("Header: Strict-Transport-Security", /max-age=63072000/.test(home.headers.get("strict-transport-security") ?? ""));
record("Header: framework is not advertised", !home.headers.has("x-powered-by"));
record("Session cookie is HttpOnly and SameSite=Lax", /HttpOnly/i.test(adminLogin.rawCookie) && /SameSite=lax/i.test(adminLogin.rawCookie), adminLogin.rawCookie);

record("Terms and Privacy pages render", (await get("/terms")).status === 200 && (await get("/privacy")).status === 200);
record("Signed-out footer links to the legal pages", home.text.includes('href="/terms"') && home.text.includes('href="/privacy"'));
record("robots.txt keeps private areas out of search engines", /Disallow: \/admin/.test((await get("/robots.txt")).text));
expectText("Signup is rejected without accepting the terms", await act("/signup", "signup", { userType: "CANDIDATE", fullName: "No Consent", email: `noconsent${stamp}@e2e.test`, city: "Karachi", password: "noconsent1" }), /accept the Terms/);
expectText("Common passwords are rejected at signup", await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Weak Pass", email: `weak${stamp}@e2e.test`, city: "Karachi", password: "password123", acceptTerms: "on" }), /too common/);

// Brute-force lockout: five wrong passwords, then even the right one is refused.
const victim = await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Lockout Target", email: `lock${stamp}@e2e.test`, city: "Karachi", password: "lockout-good-1", acceptTerms: "on" });
await confirmEmail(`lock${stamp}@e2e.test`);
for (let i = 0; i < 5; i += 1) await act("/login", "login", { email: `lock${stamp}@e2e.test`, password: `wrong-guess-${i}` });
expectText("Account locks after five wrong passwords", await act("/login", "login", { email: `lock${stamp}@e2e.test`, password: "lockout-good-1" }), /Too many attempts/);
const pinnedIp = "203.0.113.50";
let sprayBlocked = false;
for (let i = 0; i < 32 && !sprayBlocked; i += 1) {
  sprayBlocked = /Too many attempts/.test((await act("/login", "login", { email: `spray${i}-${stamp}@e2e.test`, password: "guess-1234" }, undefined, pinnedIp)).text);
}
record("One address is throttled when guessing across many accounts", sprayBlocked);

// Session revocation: a password change signs out other devices but keeps this one.
const deviceA = victim.cookie;
await db.query(`delete from "RateLimit"`);
const deviceB = (await act("/login", "login", { email: `lock${stamp}@e2e.test`, password: "lockout-good-1" })).cookie;
const changed = await act("/account", "updatePassword", { currentPassword: "lockout-good-1", newPassword: "lockout-newer-2", confirmPassword: "lockout-newer-2" }, deviceB);
expectText("Password can be changed", changed, /Password updated/);
expectRedirect("Password change signs out other devices", await get("/dashboard", deviceA), /\/login/);
record("Password change keeps the current device signed in", Boolean(changed.cookie) && (await get("/dashboard", changed.cookie)).status === 200);
const deviceC = changed.cookie;
expectRedirect("Sign out everywhere redirects to login", await act("/account", "signOutAllDevices", {}, deviceC), /^\/login/);
expectRedirect("Sign out everywhere revokes the session", await get("/dashboard", deviceC), /\/login/);

// Data rights: export and deletion.
record("Data export requires sign-in", (await get("/account/export")).status === 401);
const deviceD = (await act("/login", "login", { email: `lock${stamp}@e2e.test`, password: "lockout-newer-2" })).cookie;
const exported = await get("/account/export", deviceD);
record("Data export returns the user's data without the password hash", exported.status === 200 && exported.text.includes(`lock${stamp}@e2e.test`) && !/passwordHash|scrypt\$/.test(exported.text));
expectText("Account deletion needs the correct password", await act("/account", "removeAccount", { password: "not-my-password-1", confirmation: "DELETE" }, deviceD), /password is incorrect/);
expectRedirect("Account can be deleted", await act("/account", "removeAccount", { password: "lockout-newer-2", confirmation: "DELETE" }, deviceD), /account=deleted/);
record("Deleted account is gone from the database", (await one(`select count(*)::int as n from "User" where email = $1`, [`lock${stamp}@e2e.test`])).n === 0);
expectRedirect("Deleted account's session no longer works", await get("/dashboard", deviceD), /\/login/);

// ---------------------------------------------------------------- Two-step sign-in
/** The current 6-digit code for a base32 secret, as an authenticator app would show it (RFC 6238). */
function authenticatorCode(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const twoStepLogin = { email: `twostep${stamp}@e2e.test`, password: "twostep-pass-1" };
const T1 = (await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Two Step", city: "Karachi", acceptTerms: "on", ...twoStepLogin })).cookie;
record("Two-step sign-in is off for a new account", (await get("/account", T1)).text.includes("Set up two-step sign-in"));
await act("/account", "startTwoStep", {}, T1);
const setupPage = (await get("/account", T1)).text;
const setupKey = setupPage.match(/data-setup-key="([A-Z2-7]+)"/)?.[1] ?? "";
const recovery = (setupPage.match(/data-recovery-codes="([^"]+)"/)?.[1] ?? "").split(",").filter(Boolean);
record("Setup shows a QR code, a setup key and ten recovery codes", setupPage.includes("data:image/svg+xml;base64,") && setupKey.length === 32 && recovery.length === 10);
expectText("A wrong code does not turn two-step sign-in on", await act("/account", "confirmTwoStep", { code: "000000" }, T1), /not correct/);
expectRedirect("Sign-in is unchanged until setup is confirmed", await act("/login", "login", twoStepLogin), /^\/dashboard/);
expectRedirect("The right code turns two-step sign-in on", await act("/account", "confirmTwoStep", { code: authenticatorCode(setupKey) }, T1), /two-step=on/);
const enrolledPage = (await get("/account", T1)).text;
record("The setup key and recovery codes are not shown again", !enrolledPage.includes(setupKey) && !enrolledPage.includes(recovery[0]));
const passwordOnly = await act("/login", "login", twoStepLogin);
expectRedirect("A correct password leads to the code step", passwordOnly, /^\/login\/verify/);
record("A correct password alone does not create a session", !passwordOnly.cookie && Boolean(passwordOnly.pending));
record("The code step cannot be opened without the password step", (await get("/login/verify")).location.includes("/login"));
record("The pending sign-in cannot be used as a session", (await get("/dashboard", passwordOnly.pending.replace("tm_signin=", "tm_session="))).location.includes("/login"));
expectText("A wrong code is refused at sign-in", await act("/login/verify", "verifySignInCode", { code: "000000" }, passwordOnly.pending), /not correct/);
const withRecovery = await act("/login/verify", "verifySignInCode", { code: recovery[0] }, passwordOnly.pending);
expectRedirect("A recovery code completes sign-in", withRecovery, /^\/dashboard/);
record("The completed sign-in is a working session", (await get("/dashboard", withRecovery.cookie)).status === 200);
const secondTry = await act("/login", "login", twoStepLogin);
expectText("A recovery code cannot be used twice", await act("/login/verify", "verifySignInCode", { code: recovery[0] }, secondTry.pending), /not correct/);
expectText("Turning two-step sign-in off needs the password", await act("/account", "disableTwoStep", { password: "not-my-password-1" }, withRecovery.cookie), /password is incorrect/);
expectRedirect("Two-step sign-in can be turned off with the password", await act("/account", "disableTwoStep", { password: twoStepLogin.password }, withRecovery.cookie), /two-step=off/);
expectRedirect("After turning it off, the password signs in directly", await act("/login", "login", twoStepLogin), /^\/dashboard/);

// ---------------------------------------------------------------- CV upload
const pdfFile = (text, name = "My CV.pdf") => new File([`%PDF-1.7\n${text}\n%%EOF\n`], name, { type: "application/pdf" });
const cvEmail = `cv${stamp}@e2e.test`;
const V1 = (await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Cv Candidate", email: cvEmail, city: "Lahore", password: "cv-candidate-1", acceptTerms: "on" })).cookie;
await confirmEmail(cvEmail);
record("A candidate without a CV gets 404 for their CV", (await get("/profile/cv", V1)).status === 404);
expectText("A file that is not a PDF is refused", await act("/profile", "uploadCv", { cv: new File(["<html><script>alert(1)</script></html>"], "cv.pdf", { type: "application/pdf" }) }, V1), /must be a PDF/);
expectText("An employer cannot upload a CV", await act("/profile", "uploadCv", { cv: pdfFile("x") }, E1), /Only candidate accounts/);
expectText("A candidate can upload a PDF CV", await act("/profile", "uploadCv", { cv: pdfFile("e2e-cv-body") }, V1), /My CV\.pdf uploaded/);
record("The profile page shows the uploaded CV", (await get("/profile", V1)).text.includes('data-cv-file="My CV.pdf"'));
const ownCv = await fetch(BASE + "/profile/cv", { headers: { cookie: V1 } });
record(
  "The candidate can download their CV as an attachment",
  ownCv.status === 200 && ownCv.headers.get("content-type") === "application/pdf" && /^attachment/.test(ownCv.headers.get("content-disposition") ?? "") && ownCv.headers.get("x-content-type-options") === "nosniff" && (await ownCv.text()).includes("e2e-cv-body"),
);
record("A signed-out visitor gets 404 for the CV route", (await get("/profile/cv")).status === 404);
const cvJobs = (await db.query(
  `select j.id, u.email from "Job" j join "User" u on u.id = j."employerId"
   where j.status = 'OPEN' and j."expiresAt" > now() at time zone 'utc' and u.status = 'ACTIVE' and u.email = any($1) order by j."createdAt" desc limit 2`,
  [[`emp${stamp}@e2e.test`, "hiring@northstar.example"]],
)).rows;
const cookieFor = (email) => (email === "hiring@northstar.example" ? E2 : E1);
record("Two open jobs are available for the CV checks", cvJobs.length === 2);
record("The apply form offers to include the CV", (await get(`/jobs/${cvJobs[0].id}`, V1)).text.includes('name="includeCv"'));
expectText("Applying with the CV included succeeds", await act(`/jobs/${cvJobs[0].id}`, "applyToJob", { jobId: cvJobs[0].id, coverLetter: "", includeCv: "on" }, V1), /Application submitted/);
expectText("Applying without the CV succeeds", await act(`/jobs/${cvJobs[1].id}`, "applyToJob", { jobId: cvJobs[1].id, coverLetter: "" }, V1), /Application submitted/);
const cvApp = async (jobId) => (await one(`select a.id from "JobApplication" a join "User" u on u.id = a."candidateId" where u.email = $1 and a."jobId" = $2`, [cvEmail, jobId])).id;
const sharedApp = await cvApp(cvJobs[0].id);
const unsharedApp = await cvApp(cvJobs[1].id);
const ownerCookie = cookieFor(cvJobs[0].email);
record("The employer sees a CV download link for that applicant", (await get(`/applications?job=${cvJobs[0].id}`, ownerCookie)).text.includes(`/applications/${sharedApp}/cv`));
const employerCv = await fetch(`${BASE}/applications/${sharedApp}/cv`, { headers: { cookie: ownerCookie } });
record("The employer can download the included CV", employerCv.status === 200 && (await employerCv.text()).includes("e2e-cv-body"));
record("No link or download when the CV was not included", !(await get(`/applications?job=${cvJobs[1].id}`, cookieFor(cvJobs[1].email))).text.includes(`/applications/${unsharedApp}/cv`) && (await get(`/applications/${unsharedApp}/cv`, cookieFor(cvJobs[1].email))).status === 404);
record("Another employer cannot download the CV", (await get(`/applications/${sharedApp}/cv`, ownerCookie === E1 ? E2 : E1)).status === 404);
record("Another candidate cannot download the CV", (await get(`/applications/${sharedApp}/cv`, C2)).status === 404);
record("An administrator cannot download the CV", (await get(`/applications/${sharedApp}/cv`, A)).status === 404);
record("A signed-out visitor cannot download the CV", (await get(`/applications/${sharedApp}/cv`)).status === 404);
expectText("The candidate can remove their CV", await act("/profile", "removeCv", {}, V1), /CV was removed/);
record("After removal the employer can no longer download it", (await get(`/applications/${sharedApp}/cv`, ownerCookie)).status === 404);

// ---------------------------------------------------------------- Job alerts
record("Job alerts page renders for candidates", (await get("/alerts", V1)).text.includes("New alert"));
record("Employers are sent away from job alerts", (await get("/alerts", E1)).location.includes("/dashboard"));
expectText("An employer cannot create a job alert", await act("/alerts", "createAlert", { keyword: "x", category: "", city: "" }, E1), /candidate accounts/);
expectText("A candidate can save a search as an alert", await act("/jobs", "createAlert", { keyword: "E2E Alert Role", category: "Administration", city: "Lahore" }, V1), /Alert saved/);
expectText("The same alert cannot be saved twice", await act("/jobs", "createAlert", { keyword: "e2e alert role", category: "Administration", city: "Lahore" }, V1), /already have an alert/);
record("The jobs search offers to save the search as an alert", (await get("/jobs?q=E2E", V1)).text.includes("Email me new jobs like these"));
const alertsPage = (await get("/alerts", V1)).text;
const alertId = alertsPage.match(/data-alert-id="([a-z0-9]+)"/)?.[1] ?? "";
record("The alert is listed", Boolean(alertId) && alertsPage.includes("E2E Alert Role"));
expectText("Another candidate cannot remove the alert", await act("/alerts", "deleteAlert", { alertId }, C2), /already been removed/);
const v1User = await one(`select id from "User" where email = $1`, [cvEmail]);
const stopToken = `${v1User.id}.${createHmac("sha256", createHash("sha256").update(process.env.SESSION_SECRET ?? "").digest()).update(`job-alerts-off:${v1User.id}`).digest("base64url")}`;
const alertCount = async () => (await one(`select count(*)::int as n from "JobAlert" where "userId" = $1`, [v1User.id])).n;
if (process.env.SESSION_SECRET) {
  record("Opening the stop link shows a button and removes nothing", (await get(`/alerts/unsubscribe?token=${stopToken}`)).text.includes("Stop job alert emails") && (await alertCount()) === 1);
  expectText("A forged stop link is refused", await act("/alerts/unsubscribe", "unsubscribeAlerts", { token: `${v1User.id}.forged` }), /not valid/);
  expectRedirect("Pressing the button stops the alerts without signing in", await act("/alerts/unsubscribe", "unsubscribeAlerts", { token: stopToken }), /\/alerts\/unsubscribe\?done=1/);
  record("The alerts are gone", (await alertCount()) === 0);
} else {
  record("An invalid stop link shows a warning", (await get("/alerts/unsubscribe?token=nonsense")).text.includes("This link is not valid"));
  expectText("The candidate can remove the alert", await act("/alerts", "deleteAlert", { alertId }, V1), /Alert removed/);
  record("The alerts are gone", (await alertCount()) === 0);
}

// ---------------------------------------------------------------- Hiring workflow: screening, review, documents, messages, interviews
const hwEmployerEmail = `hw-emp${stamp}@e2e.test`;
const hwCandidateEmail = `hw-cand${stamp}@e2e.test`;
const N = (await act("/signup", "signup", { userType: "EMPLOYER", fullName: "Workflow Recruiter", businessName: "Workflow Traders", email: hwEmployerEmail, city: "Lahore", phone: "", password: "workflow-emp-1", acceptTerms: "on" })).cookie;
const M = (await act("/signup", "signup", { userType: "CANDIDATE", fullName: "Workflow Candidate", email: hwCandidateEmail, city: "Lahore", password: "workflow-cand-1", acceptTerms: "on" })).cookie;
await confirmEmail(hwEmployerEmail);
await confirmEmail(hwCandidateEmail);
await act("/profile", "updateCandidateProfile", { headline: "Reporting analyst", summary: "Reporting and coordination.", skills: "Excel, Reporting, Welding", experienceYears: "3" }, M);

const screeningQuestion = { type: "YES_NO", prompt: "Do you have a valid driving licence?", required: true, options: [], knockoutAction: "FLAG", acceptedAnswers: ["Yes"] };
const hwJobFields = { ...job(`E2E Workflow Analyst ${stamp}`), description: "Daily reporting in Excel, coordination with the sales team and customer communication." };
expectText("A free employer cannot use automatic rejection", await act("/jobs/new", "createJob", { ...hwJobFields, questions: JSON.stringify([{ ...screeningQuestion, knockoutAction: "REJECT" }]) }, N), /part of Employer Growth/);
const hwCreated = await act("/jobs/new", "createJob", { ...hwJobFields, questions: JSON.stringify([screeningQuestion]) }, N);
expectRedirect("An employer can publish a job with a screening question", hwCreated, /^\/jobs\/[a-z0-9]+\?notice=published/);
const hwJob = hwCreated.redirect.match(/\/jobs\/([a-z0-9]+)/)?.[1];
const hwQuestion = await one(`select id from "JobQuestion" where "jobId" = $1`, [hwJob]);

// Matching
const hwDashboard = await get("/dashboard", M);
record("The candidate dashboard recommends the matching job", hwDashboard.text.includes("Recommended for you") && hwDashboard.text.includes(`E2E Workflow Analyst ${stamp}`));
const hwJobPage = await get(`/jobs/${hwJob}`, M);
record("The job page tells the candidate which profile skills it mentions", /This listing mentions[^<]*2[^<]*of your[^<]*3[^<]*profile skills/.test(hwJobPage.text.replace(/<!-- -->/g, "")));
record("The apply form shows the question but not the knockout rule", hwJobPage.text.includes("Do you have a valid driving licence?") && !hwJobPage.text.includes("acceptedAnswers") && !/knockout/i.test(hwJobPage.text));

// Documents
expectText("A document that is not a PDF is refused", await act("/profile", "uploadDocument", { label: "Degree certificate", document: new File(["not a pdf"], "degree.pdf", { type: "application/pdf" }) }, M), /must be PDF files/);
expectText("A candidate can upload a supporting document", await act("/profile", "uploadDocument", { label: "Degree certificate", document: pdfFile("e2e-degree-body", "degree.pdf") }, M), /Degree certificate uploaded/);
const hwDocument = await one(`select d.id from "CandidateDocument" d join "User" u on u.id = d."userId" where u.email = $1`, [hwCandidateEmail]);

// Screening answers on the application
expectText("A required screening question must be answered", await act(`/jobs/${hwJob}`, "applyToJob", { jobId: hwJob, coverLetter: "" }, M), /Please answer the question/);
expectText("Applying with an answer and a document succeeds", await act(`/jobs/${hwJob}`, "applyToJob", { jobId: hwJob, coverLetter: "Happy to start soon.", [`answer.${hwQuestion.id}`]: "No", documentIds: hwDocument.id }, M), /Application submitted/);
const hwApp = (await one(`select a.id from "JobApplication" a join "User" u on u.id = a."candidateId" where u.email = $1 and a."jobId" = $2`, [hwCandidateEmail, hwJob])).id;
record("The job page no longer lists applicants in full and links to the applicants page", (await get(`/jobs/${hwJob}`, N)).text.includes(`/applications?job=${hwJob}`));
const hwApplicants = await get(`/applications?job=${hwJob}`, N);
record("The employer sees the answer, the screening flag and the matching skills", hwApplicants.status === 200 && hwApplicants.text.includes("Flagged by screening") && hwApplicants.text.includes("Do you have a valid driving licence?") && hwApplicants.text.includes("Skills named in your listing"));
record("The employer sees a link to the attached document", hwApplicants.text.includes(`/applications/${hwApp}/documents/${hwDocument.id}`));
const hwDocDownload = await fetch(`${BASE}/applications/${hwApp}/documents/${hwDocument.id}`, { headers: { cookie: N } });
record("The employer can download the attached document", hwDocDownload.status === 200 && (await hwDocDownload.text()).includes("e2e-degree-body"));
record("Another employer cannot download the document", (await get(`/applications/${hwApp}/documents/${hwDocument.id}`, E2)).status === 404);
record("An administrator cannot download the document", (await get(`/applications/${hwApp}/documents/${hwDocument.id}`, A)).status === 404);

// Notes, rating, bulk updates
expectText("The employer can add a private note", await act("/applications", "addNote", { applicationId: hwApp, body: "E2E private note: strong on reporting." }, N), /Note saved/);
await act("/applications", "rateApplication", { applicationId: hwApp, rating: "4" }, N);
record("The rating is stored", (await one(`select "employerRating" from "JobApplication" where id = $1`, [hwApp])).employerRating === 4);
expectText("Another employer cannot add a note", await act("/applications", "addNote", { applicationId: hwApp, body: "Intruding note" }, E2), /Application not found/);
const hwCandidateList = await get("/applications", M);
record("The candidate never sees the note, the rating or the screening flag", hwCandidateList.status === 200 && !hwCandidateList.text.includes("E2E private note") && !hwCandidateList.text.includes("Flagged by screening"));
expectText("Bulk updates need Employer Growth", await act("/applications", "bulkUpdateStatus", { applicationIds: hwApp, status: "REVIEWING" }, N), /part of Employer Growth/);

// Messages and the navigation badge
const messageCount = async () => (await one(`select count(*)::int as n from "ApplicationMessage" where "applicationId" = $1`, [hwApp])).n;
expectText("A candidate cannot send the first message", await act(`/applications/${hwApp}`, "sendThreadMessage", { applicationId: hwApp, body: "Any update?" }, M), /once the employer sends the first message/);
await act(`/applications/${hwApp}`, "sendThreadMessage", { applicationId: hwApp, body: "E2E hello from the employer." }, N);
record("The employer can open the conversation", (await messageCount()) === 1);
expectText("An outsider cannot write in the conversation", await act(`/applications/${hwApp}`, "sendThreadMessage", { applicationId: hwApp, body: "Intruder" }, E2), /Conversation not found/);
record("An outsider gets 404 for the conversation", (await get(`/applications/${hwApp}`, E2)).status === 404 && (await get(`/applications/${hwApp}`, C2)).status === 404 && (await get(`/applications/${hwApp}`, A)).status !== 200);
record("The navigation shows the candidate one unread message", (await get("/dashboard", M)).text.includes('data-nav-badge="1"'));
record("The sender has no unread badge", !(await get("/dashboard", N)).text.includes("data-nav-badge"));
record("The candidate can read the message", (await get(`/applications/${hwApp}`, M)).text.includes("E2E hello from the employer."));
record("Opening the conversation clears the badge", !(await get("/dashboard", M)).text.includes("data-nav-badge"));
await act(`/applications/${hwApp}`, "sendThreadMessage", { applicationId: hwApp, body: "E2E reply from the candidate." }, M);
record("The candidate can reply once the employer has written", (await messageCount()) === 2 && (await get("/applications", N)).text.includes('data-nav-badge="1"'));

const hwEmployerDashboard = (await get("/dashboard", N)).text.replace(/<!-- -->/g, "");
record("The employer dashboard lists what needs attention and the pipeline", hwEmployerDashboard.includes("Needs your attention") && hwEmployerDashboard.includes("New applicant to review") && hwEmployerDashboard.includes("Unread message from candidates") && hwEmployerDashboard.includes("Applicants by status") && hwEmployerDashboard.includes(`E2E Workflow Analyst ${stamp}`));
const hwCandidateDashboard = (await get("/dashboard", M)).text.replace(/<!-- -->/g, "");
record("The candidate dashboard shows their pipeline and profile progress", hwCandidateDashboard.includes("Your applications by status") && hwCandidateDashboard.includes("Finish your profile") && !hwCandidateDashboard.includes("E2E private note"));

// Reporting and moderation
const hwMessage = await one(`select m.id from "ApplicationMessage" m join "User" u on u.id = m."senderId" where m."applicationId" = $1 and u.email = $2`, [hwApp, hwEmployerEmail]);
expectText("A member cannot report their own message", await act(`/applications/${hwApp}`, "reportThreadMessage", { messageId: hwMessage.id, reason: "Reporting myself" }, N), /your own message/);
expectText("An outsider cannot report a message", await act(`/applications/${hwApp}`, "reportThreadMessage", { messageId: hwMessage.id, reason: "Not my conversation" }, C2), /Message not found/);
expectText("The candidate can report the employer's message", await act(`/applications/${hwApp}`, "reportThreadMessage", { messageId: hwMessage.id, reason: "E2E report reason." }, M), /Report sent/);
expectText("The same message cannot be reported twice", await act(`/applications/${hwApp}`, "reportThreadMessage", { messageId: hwMessage.id, reason: "E2E report again." }, M), /already reported/);
record("The sender is not shown that they were reported", !(await get(`/applications/${hwApp}`, N)).text.includes("You reported this"));
expectRedirect("Members cannot open the reports page", await get("/admin/reports", N), /\/dashboard/);
const reportsPage = await get("/admin/reports", A);
const hwReport = reportsPage.text.match(/data-report-id="([a-z0-9]+)"/)?.[1] ?? "";
record("The administrator sees the reported message, the reason and a badge", reportsPage.status === 200 && reportsPage.text.includes("E2E hello from the employer.") && reportsPage.text.includes("E2E report reason.") && reportsPage.text.includes("data-nav-badge"));
record("The administrator does not see the rest of the conversation", !reportsPage.text.includes("E2E reply from the candidate."));
expectText("Members cannot resolve a report", await act("/admin/reports", "reviewMessageReport", { reportId: hwReport, decision: "remove" }, N), /Admin access required/);
expectText("The administrator can remove the message", await act("/admin/reports", "reviewMessageReport", { reportId: hwReport, decision: "remove" }, A), /Message removed/);
const afterRemoval = await get(`/applications/${hwApp}`, M);
record("A removed message is hidden from both participants", afterRemoval.text.includes("removed by our team") && !afterRemoval.text.includes("E2E hello from the employer.") && !(await get(`/applications/${hwApp}`, N)).text.includes("E2E hello from the employer."));
record("The removal is in the audit log without the message text", (await one(`select count(*)::int as n from "AdminAuditLog" where action = 'MESSAGE_REMOVED' and "targetId" = $1 and details::text not like '%E2E hello%'`, [hwMessage.id])).n === 1);

// Interviews
const pktInput = (hoursAhead) => new Date(Date.now() + (hoursAhead + 5) * 60 * 60 * 1000).toISOString().slice(0, 16);
const interviewFields = { applicationId: hwApp, slots: pktInput(20), mode: "VIDEO", durationMinutes: "30", location: "https://meet.example/e2e", note: "" };
expectText("A candidate cannot propose an interview", await act(`/applications/${hwApp}`, "proposeInterviewAction", interviewFields, M), /employer|not found/i);
expectText("A proposed time must be in the future", await act(`/applications/${hwApp}`, "proposeInterviewAction", { ...interviewFields, slots: pktInput(-2) }, N), /in the future/);
expectText("The employer can propose an interview", await act(`/applications/${hwApp}`, "proposeInterviewAction", interviewFields, N), /Interview proposed/);
const hwInterview = await one(`select i.id, s.id as "slotId" from "Interview" i join "InterviewSlot" s on s."interviewId" = i.id where i."applicationId" = $1`, [hwApp]);
expectText("The employer cannot accept their own proposal", await act(`/applications/${hwApp}`, "acceptSlotAction", { interviewId: hwInterview.id, slotId: hwInterview.slotId }, N), /waiting for the other side/);
expectText("The candidate can accept a proposed time", await act(`/applications/${hwApp}`, "acceptSlotAction", { interviewId: hwInterview.id, slotId: hwInterview.slotId }, M), /Interview confirmed/);
const calendarFile = await fetch(`${BASE}/interviews/${hwInterview.id}/calendar`, { headers: { cookie: M } });
record("A participant can download the calendar file", calendarFile.status === 200 && /text\/calendar/.test(calendarFile.headers.get("content-type") ?? "") && (await calendarFile.text()).includes("BEGIN:VEVENT"));
record("An outsider cannot download the calendar file", (await get(`/interviews/${hwInterview.id}/calendar`, E2)).status === 404 && (await get(`/interviews/${hwInterview.id}/calendar`)).status === 404);
if (process.env.CRON_SECRET) {
  const cron = await fetch(`${BASE}/api/cron/daily`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  const cronResult = cron.status === 200 ? await cron.json() : {};
  record("The daily job sends the interview reminder", cronResult.interviewReminders >= 1 && (await one(`select "reminderSentAt" from "Interview" where id = $1`, [hwInterview.id])).reminderSentAt !== null, JSON.stringify(cronResult));
  const again = await (await fetch(`${BASE}/api/cron/daily`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).json();
  record("The reminder is sent only once", again.interviewReminders === 0, JSON.stringify(again));
}

// Reuse, withdrawal
record("The apply form offers to start from the last application", (await get(`/jobs/${cvJobs[0].id}`, M)).text.includes("Start from my last application"));
record("Reusing fills in the earlier cover letter", (await get(`/jobs/${cvJobs[0].id}?reuse=1`, M)).text.includes("Happy to start soon."));
expectText("Another candidate cannot withdraw the application", await act("/applications", "withdrawMyApplication", { applicationId: hwApp }, C2), /not found/i);
expectText("The candidate can withdraw the application", await act("/applications", "withdrawMyApplication", { applicationId: hwApp }, M), /Application withdrawn/);
record("Withdrawing cancels the interview", (await one(`select status from "Interview" where id = $1`, [hwInterview.id])).status === "CANCELLED");
expectText("A withdrawn application closes the conversation", await act(`/applications/${hwApp}`, "sendThreadMessage", { applicationId: hwApp, body: "Are you still there?" }, N), /withdrawn/);
record("The employer can no longer download the document", (await get(`/applications/${hwApp}/documents/${hwDocument.id}`, N)).status === 404);
record("Workflow pages render for both sides", (await get("/applications?status=WITHDRAWN", M)).status === 200 && (await get(`/applications/${hwApp}`, N)).status === 200 && (await get("/profile", M)).text.includes("Degree certificate"));

// ---------------------------------------------------------------- Online payment (no provider keys in this environment)
record("Without provider keys the membership page offers only the manual request", !(await get("/pricing", V1)).text.includes("by card") && (await get("/pricing", V1)).text.includes("Payment reference"));
expectText("Online payment cannot be started without provider keys", await act("/pricing", "payOnline", { plan: "CANDIDATE_PRO" }, V1), /Online payment is not available/);
expectText("A member cannot pay for another role's plan", await act("/pricing", "payOnline", { plan: "EMPLOYER_GROWTH" }, V1), /not available for this account type/);
record("The payment return address sends signed-out visitors to login", (await get("/pricing/return?payment=anything")).location.includes("/login"));
record("Opening the return address with a made-up payment activates nothing", (await get("/pricing/return?payment=made-up", V1)).location.includes("/pricing?payment=unknown") && (await one(`select count(*)::int as n from "Subscription" where "userId" = $1`, [v1User.id])).n === 0);
record("The return notice is shown on the membership page", (await get("/pricing?payment=unknown", V1)).text.includes("We could not find that payment"));
const hook = await fetch(BASE + "/api/payments/safepay", { method: "POST", headers: { "content-type": "application/json", "x-sfpy-signature": "00" }, body: JSON.stringify({ type: "payment.succeeded", data: { tracker: "track_forged000" } }) });
record("The payment webhook is closed when no webhook secret is set", hook.status === 404);

const logout = await act("/dashboard", "logout", {}, C1);
record("Logout clears the session cookie", logout.cleared, `${logout.status} ${logout.redirect}`);

await db.end();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} end-to-end checks passed.`);
process.exit(failed.length ? 1 : 0);
