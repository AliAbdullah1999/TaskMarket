#!/usr/bin/env node
/**
 * End-to-end smoke test against a RUNNING production server (`next start`) that is
 * connected to the seeded *test* database. It drives real HTTP requests, including
 * real Server Action calls, as guests, workers, employers and an administrator.
 *
 *   E2E_BASE_URL=http://localhost:3100 DATABASE_URL=<test db url> node scripts/e2e-smoke.mjs
 *
 * The script refuses to run unless DATABASE_URL points at a database whose name contains "test".
 */
import { createHash } from "node:crypto";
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
const W = `worker${stamp}@e2e.test`;
const E = `emp${stamp}@e2e.test`;
const E2 = `emp2${stamp}@e2e.test`;
const PHONE = "03001112222";
const userRow = (email, type) => one(`select id, "emailVerifiedAt" from "User" where email = $1 and "userType" = $2::"UserType"`, [email, type]);
/** Stands in for reading the emailed code (emails are not delivered here): stores a known code the way the server does. */
async function plantCode(email, type, code) {
  const { id } = await userRow(email, type);
  await db.query(
    `insert into "AuthToken" ("id", "userId", "purpose", "tokenHash", "expiresAt") values ($1, $2, 'EMAIL_VERIFICATION'::"AuthTokenPurpose", $3, (now() at time zone 'utc') + interval '30 minutes')`,
    [`e2e${stamp}${code}`, id, createHash("sha256").update(`email-code:${id}:${code}`).digest("hex")],
  );
}

// ---------------------------------------------------------------- Guests: this is not a job board
const home = await get("/");
record("Home page explains the service to employers", home.status === 200 && home.text.includes('id="how-it-works"') && home.text.includes('id="workers"'));
record("Home page shows no plans or prices", !home.text.includes('id="pricing"') && !["1,500", "5,000", "10,000", "Simple pricing"].some((text) => home.text.includes(text)));
for (const [page, heading] of [["/about", "Hiring by skill"], ["/how-it-works", "From a need to a person you can call"], ["/employers", "Find skilled people without asking around"], ["/workers", "Let employers find you for what you can do"], ["/faq", "Questions, answered"], ["/contact", "Get in touch"]]) {
  const res = await get(page);
  record(`Marketing page ${page} is public`, res.status === 200 && res.text.includes(heading), `status ${res.status}`);
}
const sitemapXml = await get("/sitemap.xml");
record("The sitemap lists the marketing pages", ["/about", "/how-it-works", "/employers", "/workers", "/faq", "/contact"].every((page) => sitemapXml.text.includes(`${page}</loc>`)));
const pricingGuest = await get("/pricing");
record("Pricing shows the three employer plans at yearly prices, and no worker plan", pricingGuest.status === 200 && ["EMPLOYER_BASIC", "EMPLOYER_GROWTH", "EMPLOYER_BUSINESS"].every((plan) => pricingGuest.text.includes(`data-plan="${plan}"`)) && pricingGuest.text.includes("1,500") && pricingGuest.text.includes("5,000") && pricingGuest.text.includes("10,000") && !pricingGuest.text.includes("Candidate Pro"));
record("Pricing shows the service fee by worker category, with the free replacements", pricingGuest.text.includes("Daily-wage or task worker") && pricingGuest.text.includes("Salaried worker") && pricingGuest.text.includes("10,000") && /free replacements/.test(pricingGuest.text));
for (const gone of ["/jobs", "/jobs/new", "/jobs/manage", "/applications", "/alerts", "/admin/jobs", "/admin/reports"]) {
  record(`Retired page ${gone} is gone (404)`, (await get(gone)).status === 404);
}
expectRedirect("Guests cannot open the worker search", await get("/candidates"), /\/login/);
expectRedirect("Guests cannot open unlocked contacts", await get("/contacts"), /\/login/);
const sitemap = (await get("/sitemap.xml")).text;
record("The sitemap lists no jobs or worker profiles", sitemap.includes("/pricing") && !sitemap.includes("/jobs") && !sitemap.includes("/candidates"));
record("robots.txt keeps private areas out of search engines", /Disallow: \/admin/.test((await get("/robots.txt")).text) && /Disallow: \/candidates/.test((await get("/robots.txt")).text));
record("Guest header has no job links", !home.text.includes('href="/jobs"'));
for (const page of ["/login", "/signup", "/signup/worker", "/signup/employer"]) {
  const text = (await get(page)).text;
  record(`${page} shows the landmarks photo`, text.includes("auth-landmarks"));
}
const signupChooser = (await get("/signup")).text;
record("/signup only sends people to the worker or employer page", signupChooser.includes('href="/signup/worker"') && signupChooser.includes('href="/signup/employer"') && !signupChooser.includes('name="password"'));
const workerSignup = (await get("/signup/worker")).text;
record("The worker sign-up page registers workers only", /name="userType"[^>]*value="CANDIDATE"|value="CANDIDATE"[^>]*name="userType"/.test(workerSignup) && workerSignup.includes('name="workType"') && !workerSignup.includes('name="businessName"'));
const employerSignup = (await get("/signup/employer")).text;
record("The employer sign-up page registers employers only", /name="userType"[^>]*value="EMPLOYER"|value="EMPLOYER"[^>]*name="userType"/.test(employerSignup) && employerSignup.includes('name="businessName"') && !employerSignup.includes('name="workType"'));
expectRedirect("An old ?role=EMPLOYER link goes to the employer page", await get("/signup?role=EMPLOYER"), /\/signup\/employer$/);
expectRedirect("An old ?role=CANDIDATE link goes to the worker page", await get("/signup?role=CANDIDATE"), /\/signup\/worker$/);

// ---------------------------------------------------------------- Worker: register, confirm by code, profile only
expectText("A worker must give a mobile number", await act("/signup/worker", "signup", { userType: "CANDIDATE", fullName: "E2E Worker", email: W, city: "Karachi", phone: "", workType: "DAILY_WAGE", password: "workerpass1", acceptTerms: "on" }), /mobile number/);
expectText("Signup cannot create an admin", await act("/signup/worker", "signup", { userType: "ADMIN", fullName: "Evil", email: `evil${stamp}@e2e.test`, city: "Karachi", phone: PHONE, workType: "DAILY_WAGE", password: "workerpass1", acceptTerms: "on" }), /"error"/);
expectText("A worker must choose a kind of work", await act("/signup/worker", "signup", { userType: "CANDIDATE", fullName: "E2E Worker", email: W, city: "Karachi", phone: PHONE, workType: "", password: "workerpass1", acceptTerms: "on" }), /daily-wage or salaried/);
const signupWorker = await act("/signup/worker", "signup", { userType: "CANDIDATE", fullName: "E2E Worker", email: W, city: "Karachi", phone: PHONE, workType: "DAILY_WAGE", password: "workerpass1", acceptTerms: "on" });
expectRedirect("Worker registration goes to the code page", signupWorker, /^\/verify-email/);
const C = signupWorker.cookie;
record("Worker registration sets a session cookie", Boolean(C));
record("The code page asks for the 6-digit code", (await get("/verify-email", C)).text.includes("Enter your code"));
record("Unconfirmed members see the confirmation banner", (await get("/dashboard", C)).text.includes("We sent a 6-digit code"));
expectText("A wrong code is refused", await act("/verify-email", "confirmEmailCode", { code: "000000" }, C), /not correct or has expired/);
expectText("A code must be 6 digits", await act("/verify-email", "confirmEmailCode", { code: "12ab" }, C), /6-digit code/);
expectText("A new code can be sent", await act("/verify-email", "resendVerificationEmail", {}, C), /New code sent/);
await plantCode(W, "CANDIDATE", "246813");
record("The address is not confirmed before the code is entered", (await userRow(W, "CANDIDATE")).emailVerifiedAt === null);
expectRedirect("The right code confirms the address", await act("/verify-email", "confirmEmailCode", { code: "246 813" }, C), /^\/verify-email/);
record("The address is confirmed in the database", (await userRow(W, "CANDIDATE")).emailVerifiedAt !== null);
record("The code page reports success", (await get("/verify-email", C)).text.includes("Email confirmed"));

const workerDash = await get("/dashboard", C);
record("Worker dashboard loads without the banner", workerDash.status === 200 && !workerDash.text.includes("We sent a 6-digit code"));
record("Worker navigation has only overview, profile and settings", workerDash.text.includes('href="/profile"') && workerDash.text.includes('href="/account"') && !/href="\/(jobs|applications|alerts|billing|pricing|candidates|contacts)"/.test(workerDash.text));
expectRedirect("Workers have no pricing page", await get("/pricing", C), /\/dashboard/);
expectRedirect("Workers have no billing page", await get("/billing", C), /\/dashboard/);
expectRedirect("Workers cannot search other workers", await get("/candidates", C), /\/dashboard/);
expectRedirect("Workers cannot open unlocked contacts", await get("/contacts", C), /\/dashboard/);
expectText("Workers cannot buy a plan", await act("/pricing", "requestSubscription", { plan: "CANDIDATE_PRO", reference: "" }, C), /employer accounts/);
expectText("Workers cannot start a card payment", await act("/pricing", "payOnline", { plan: "CANDIDATE_PRO" }, C), /employer accounts/);

await act("/profile", "updateCandidateProfile", { headline: "E2E Electrician", summary: `House wiring and repairs. Call me on ${PHONE} or e2e.worker@mail.test`, skills: "Wiring, Solar", experienceYears: "6", isPublic: "on", workType: "DAILY_WAGE" }, C);
const workerProfile = await one(`select cp.id, cp."isPublic", cp.headline from "CandidateProfile" cp join "User" u on u.id = cp."userId" where u.email = $1`, [W]);
record("The worker can save their profile, visible to employers", workerProfile.headline === "E2E Electrician" && workerProfile.isPublic === true);
const PID = workerProfile.id;
const profilePage = await get("/profile", C);
record("The worker profile page has no job-board parts", profilePage.status === 200 && profilePage.text.includes("Show my profile to employers") && !profilePage.text.includes("Other documents"));
expectText("A worker cannot remove their mobile number", await act("/account", "updateAccount", { fullName: "E2E Worker", city: "Karachi", phone: "" }, C), /mobile number/);

// ---------------------------------------------------------------- Employer: plan first, then search without contact details
const signupEmployer = await act("/signup/employer", "signup", { userType: "EMPLOYER", fullName: "E2E Recruiter", businessName: "E2E Traders", email: E, city: "Lahore", phone: "", password: "employer1", acceptTerms: "on" });
expectRedirect("Employer registration goes to the code page", signupEmployer, /^\/verify-email/);
const EC = signupEmployer.cookie;
expectText("An unconfirmed employer cannot unlock anyone", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC), /confirm|6-digit code/i);
await confirmEmail(E);
const employerDash = await get("/dashboard", EC);
record("Employer navigation offers the worker search and unlocked contacts, and no job posting", employerDash.text.includes('href="/candidates"') && employerDash.text.includes('href="/contacts"') && !/href="\/jobs/.test(employerDash.text));
record("Without a plan the search shows no workers", !(await get("/candidates", EC)).text.includes(`/candidates/${PID}`));
expectText("Without a plan nobody can be unlocked", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC), /active plan is needed/);

expectText("The employer can request the plan", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_GROWTH", reference: "IBFT-E2E-001" }, EC), /Request submitted/);
const planRequest = await one(`select s.id from "Subscription" s join "User" u on u.id = s."userId" where u.email = $1 and s.status = 'REQUESTED'`, [E]);
const adminLogin = await act("/login", "login", { email: "admin@careermarket.pk", password: "password123" });
expectRedirect("Admin can log in", adminLogin, /^\/dashboard/);
const A = adminLogin.cookie;
expectText("Non-admin cannot approve a membership", await act("/admin", "reviewSubscription", { subscriptionId: planRequest.id, decision: "approve", paymentReference: "FAKE-123" }, EC), /Admin access required/);
expectText("Admin can approve a membership", await act("/admin", "reviewSubscription", { subscriptionId: planRequest.id, decision: "approve", paymentReference: "IBFT-E2E-001", note: "" }, A), /Plan activated for one year/);

const search = await get("/candidates?q=E2E+Electrician", EC);
record("With a plan the search lists the worker by reference", search.status === 200 && search.text.includes(`/candidates/${PID}`) && /Worker (<!-- -->)?W-[A-Z0-9]{6}/.test(search.text));
record("The search never shows the worker's name, phone or email", !search.text.includes("E2E Worker") && !search.text.includes(PHONE) && !search.text.includes(W) && !search.text.includes("e2e.worker@mail.test"));
record("Searching by a worker's name finds nobody", !(await get("/candidates?q=E2E+Worker", EC)).text.includes(`/candidates/${PID}`));
const locked = await get(`/candidates/${PID}`, EC);
record("The technical profile shows skills and experience", locked.status === 200 && locked.text.includes("E2E Electrician") && /wiring/i.test(locked.text));
record("The technical profile hides name, phone and email, even ones typed into the summary", !locked.text.includes("E2E Worker") && !locked.text.includes(PHONE) && !locked.text.includes(W) && !locked.text.includes("e2e.worker@mail.test") && locked.text.includes("[contact hidden]"));
record("The profile shows one fee, set by the worker's category", locked.text.includes("data-unlock-fee") && locked.text.includes("Daily-wage worker") && !locked.text.includes("data-contact-unlocked"));
record("The CV route answers not found before the unlock", (await get(`/contacts/${PID}/cv`, EC)).status === 404);

// ---------------------------------------------------------------- Unlocking contact details
expectText("Card payment is refused when no gateway is configured", await act(`/candidates/${PID}`, "payUnlock", { profileId: PID, }, EC), /Online payment is not available/);
expectText("The employer can pay the fee by transfer", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "TRX-E2E-100" }, EC), /Request submitted/);
const unlock = await one(`select cu.id, cu.amount, cu.status from "ContactUnlock" cu join "User" u on u.id = cu."employerId" where u.email = $1`, [E]);
record("A daily-wage unlock costs 100 rupees and waits for confirmation", unlock.amount === 100 && unlock.status === "PENDING", JSON.stringify(unlock));
expectText("The same worker cannot be requested twice", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC), /already waiting/);
const waiting = await get("/contacts", EC);
record("A waiting request shows no contact details", waiting.status === 200 && !waiting.text.includes(PHONE) && !waiting.text.includes(W) && !waiting.text.includes("data-unlocked-contact"));
record("The profile still hides the contact while waiting", !(await get(`/candidates/${PID}`, EC)).text.includes(PHONE));

expectRedirect("Employers cannot open the unlock review page", await get("/admin/unlocks", EC), /\/dashboard/);
const reviewPage = await get("/admin/unlocks", A);
record("The administrator sees the request to review", reviewPage.status === 200 && reviewPage.text.includes("data-unlock-request") && reviewPage.text.includes("TRX-E2E-100"));
record("The administrator's navigation shows the pending count", /data-nav-badge/.test(reviewPage.text));
expectText("Non-admin cannot approve an unlock", await act("/admin/unlocks", "reviewUnlock", { unlockId: unlock.id, decision: "approve", paymentReference: "TRX-E2E-100", note: "" }, EC), /Admin access required/);
expectText("Approval needs the confirmed payment reference", await act("/admin/unlocks", "reviewUnlock", { unlockId: unlock.id, decision: "approve", paymentReference: "", note: "" }, A), /payment reference/);
expectText("The administrator can confirm the payment", await act("/admin/unlocks", "reviewUnlock", { unlockId: unlock.id, decision: "approve", paymentReference: "TRX-E2E-100", note: "" }, A), /Contact details unlocked/);
expectText("Reviewing twice is rejected", await act("/admin/unlocks", "reviewUnlock", { unlockId: unlock.id, decision: "reject", paymentReference: "", note: "late" }, A), /already been reviewed/);

const contacts = await get("/contacts", EC);
record("Unlocked contacts show the worker's name, phone and email", contacts.text.includes("data-unlocked-contact") && contacts.text.includes("E2E Worker") && contacts.text.includes(PHONE) && contacts.text.includes(W));
const unlockedProfile = await get(`/candidates/${PID}`, EC);
record("The profile now shows the contact details", unlockedProfile.text.includes("data-contact-unlocked") && unlockedProfile.text.includes(PHONE) && unlockedProfile.text.includes("E2E Worker"));
expectText("An unlocked worker cannot be charged for again", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC), /already unlocked/);
const billing = await get("/billing", EC);
record("Billing lists the plan and the service fee paid", billing.status === 200 && billing.text.includes("Service fees for unlocked contacts") && billing.text.includes("E2E Worker") && billing.text.includes("TRX-E2E-100"));
const adminPage = await get("/admin", A);
record("The admin console counts unlocked contacts and has no job moderation", adminPage.status === 200 && adminPage.text.includes("Contacts unlocked") && !adminPage.text.includes("/admin/jobs"));

// A second employer with a plan sees nothing of the first employer's unlock.
const signupE2 = await act("/signup/employer", "signup", { userType: "EMPLOYER", fullName: "E2E Rival", businessName: "Rival Traders", email: E2, city: "Lahore", phone: "", password: "employer2", acceptTerms: "on" });
const EC2 = signupE2.cookie;
await confirmEmail(E2);
expectText("An employer can request the Basic plan", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_BASIC", reference: "IBFT-E2E-002" }, EC2), /Request submitted/);
const planRequest2 = await one(`select s.id from "Subscription" s join "User" u on u.id = s."userId" where u.email = $1 and s.status = 'REQUESTED'`, [E2]);
await act("/admin", "reviewSubscription", { subscriptionId: planRequest2.id, decision: "approve", paymentReference: "IBFT-E2E-002", note: "" }, A);
const rivalView = await get(`/candidates/${PID}`, EC2);
record("Another employer still sees only the technical profile", rivalView.status === 200 && !rivalView.text.includes(PHONE) && !rivalView.text.includes("E2E Worker") && !rivalView.text.includes("data-contact-unlocked"));
record("Another employer's contacts list is empty", !(await get("/contacts", EC2)).text.includes(PHONE));
record("Another employer cannot download the CV", (await get(`/contacts/${PID}/cv`, EC2)).status === 404);
expectText("The Basic employer can request a daily-wage worker", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC2), /Request submitted/);
const salaried = await one(`select cu.id, cu.amount from "ContactUnlock" cu join "User" u on u.id = cu."employerId" where u.email = $1`, [E2]);
record("A daily-wage worker costs 100 rupees on Basic too", salaried.amount === 100, JSON.stringify(salaried));
expectText("The first employer cannot cancel the rival's request", await act("/contacts", "cancelUnlock", { unlockId: salaried.id, profileId: PID }, EC), /already been reviewed/);
expectText("An employer can cancel their own waiting request", await act("/contacts", "cancelUnlock", { unlockId: salaried.id, profileId: PID }, EC2), /Request cancelled/);

// ---------------------------------------------------------------- Salaried workers: plan coverage, fee per hiring, two free replacements
const salariedWorkers = [];
for (const n of [1, 2, 3, 4]) {
  const email = `sal${n}${stamp}@e2e.test`;
  const signup = await act("/signup/worker", "signup", { userType: "CANDIDATE", fullName: `E2E Salaried ${n}`, email, city: "Lahore", phone: `0300222333${n}`, workType: "SALARIED", password: "workerpass1", acceptTerms: "on" });
  await confirmEmail(email);
  await act("/profile", "updateCandidateProfile", { headline: `E2E Accountant ${n}`, summary: "Bookkeeping and payroll.", skills: "Excel, Payroll", experienceYears: "4", isPublic: "on", workType: "SALARIED" }, signup.cookie);
  const row = await one(`select cp.id, cp."workType" from "CandidateProfile" cp join "User" u on u.id = cp."userId" where u.email = $1`, [email]);
  salariedWorkers.push({ email, phone: `0300222333${n}`, pid: row.id, workType: row.workType });
}
record("Workers can register as salaried", salariedWorkers.every((item) => item.workType === "SALARIED"));
const [S1, S2, S3, S4] = salariedWorkers;
const basicSearch = await get("/candidates?q=E2E+Accountant", EC2);
record("The Basic plan does not list salaried workers", basicSearch.status === 200 && !salariedWorkers.some((item) => basicSearch.text.includes(`/candidates/${item.pid}`)) && basicSearch.text.includes("Move to Pro or Business"));
record("The Basic plan cannot open a salaried worker's profile", (await get(`/candidates/${S1.pid}`, EC2)).status === 404);
expectText("The Basic plan cannot unlock a salaried worker", await act(`/candidates/${S1.pid}`, "requestUnlock", { profileId: S1.pid, reference: "" }, EC2), /daily-wage workers only/);
const proSearch = await get("/candidates?type=SALARIED&q=E2E+Accountant", EC);
record("The Pro plan lists salaried workers and can filter by category", salariedWorkers.every((item) => proSearch.text.includes(`/candidates/${item.pid}`)) && !proSearch.text.includes(`/candidates/${PID}`));
const salariedProfile = await get(`/candidates/${S1.pid}`, EC);
record("A salaried profile shows the fee per hiring", salariedProfile.status === 200 && salariedProfile.text.includes("Salaried worker") && salariedProfile.text.includes("15,000") && !salariedProfile.text.includes(S1.phone));
expectText("A replacement is refused before any salaried hiring exists", await act(`/candidates/${S1.pid}`, "replaceUnlock", { profileId: S1.pid, hiringId: "nothing", reason: "The worker did not join on the agreed date." }, EC), /Choose the hiring/);
expectText("The Pro employer can pay for a salaried hiring by transfer", await act(`/candidates/${S1.pid}`, "requestUnlock", { profileId: S1.pid, reference: "TRX-E2E-15000" }, EC), /Request submitted/);
const hiring = await one(`select cu.id, cu.amount, cu."hireType" from "ContactUnlock" cu join "User" u on u.id = cu."candidateId" where u.email = $1`, [S1.email]);
record("A salaried hiring costs 15,000 rupees", hiring.amount === 15000 && hiring.hireType === "SALARIED", JSON.stringify(hiring));
expectText("The administrator confirms the salaried hiring", await act("/admin/unlocks", "reviewUnlock", { unlockId: hiring.id, decision: "approve", paymentReference: "TRX-E2E-15000", note: "" }, A), /Contact details unlocked/);
record("The hiring shows two free replacements", /data-replacements-left/.test((await get("/contacts", EC)).text));
const replacePage = await get(`/candidates/${S2.pid}`, EC);
record("Another salaried profile offers a free replacement", replacePage.text.includes("Use a free replacement") && replacePage.text.includes("E2E Salaried 1"));
expectText("A replacement needs a reason", await act(`/candidates/${S2.pid}`, "replaceUnlock", { profileId: S2.pid, hiringId: hiring.id, reason: "no" }, EC), /at least 10 characters/);
expectText("Another employer cannot use this hiring's replacements", await act(`/candidates/${S2.pid}`, "replaceUnlock", { profileId: S2.pid, hiringId: hiring.id, reason: "The worker did not join on the agreed date." }, EC2), /daily-wage workers only|Choose the hiring/);
expectText("The first replacement is free", await act(`/candidates/${S2.pid}`, "replaceUnlock", { profileId: S2.pid, hiringId: hiring.id, reason: "The worker did not join on the agreed date." }, EC), /Replacement used.*1 replacement left/);
const firstReplacement = await one(`select cu.amount, cu.status, cu."replacesId" from "ContactUnlock" cu join "User" u on u.id = cu."candidateId" where u.email = $1`, [S2.email]);
record("The replacement is unlocked at no charge and linked to the hiring", firstReplacement.amount === 0 && firstReplacement.status === "UNLOCKED" && firstReplacement.replacesId === hiring.id, JSON.stringify(firstReplacement));
record("The replacement's contact details are shown", (await get(`/candidates/${S2.pid}`, EC)).text.includes(S2.phone));
expectText("The second replacement is free", await act(`/candidates/${S3.pid}`, "replaceUnlock", { profileId: S3.pid, hiringId: hiring.id, reason: "The second worker left in the first week." }, EC), /no replacements left/);
expectText("A third replacement is refused", await act(`/candidates/${S4.pid}`, "replaceUnlock", { profileId: S4.pid, hiringId: hiring.id, reason: "The third worker also left quickly." }, EC), /Choose the hiring|Both replacements/);
record("After two replacements the next profile no longer offers one", !(await get(`/candidates/${S4.pid}`, EC)).text.includes("Use a free replacement"));
expectText("The next worker is a new hiring with the fee again", await act(`/candidates/${S4.pid}`, "requestUnlock", { profileId: S4.pid, reference: "" }, EC), /Request submitted/);
const newHiring = await one(`select cu.amount, cu.status from "ContactUnlock" cu join "User" u on u.id = cu."candidateId" where u.email = $1`, [S4.email]);
record("The new hiring is charged 15,000 rupees and waits for payment", newHiring.amount === 15000 && newHiring.status === "PENDING", JSON.stringify(newHiring));
record("The administrator sees replacements with their reasons", (await get("/admin/unlocks", A)).text.includes("The worker did not join on the agreed date."));

// Plans: a higher plan can be bought at any time, a lower or equal one cannot.
expectText("An employer on Pro cannot buy Basic", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_BASIC", reference: "" }, EC), /already have an active plan/);
const employerPricing = await get("/pricing", EC);
record("The employer's pricing page marks the current plan and offers the upgrade", employerPricing.status === 200 && employerPricing.text.includes("Your plan") && /Upgrade to/.test(employerPricing.text));
expectText("An employer on Basic can upgrade to Business", await act("/pricing", "requestSubscription", { plan: "EMPLOYER_BUSINESS", reference: "IBFT-E2E-003" }, EC2), /Request submitted/);
const upgradeRequest = await one(`select s.id from "Subscription" s join "User" u on u.id = s."userId" where u.email = $1 and s.status = 'REQUESTED'`, [E2]);
await act("/admin", "reviewSubscription", { subscriptionId: upgradeRequest.id, decision: "approve", paymentReference: "IBFT-E2E-003", note: "" }, A);
const businessProfile = await get(`/candidates/${S1.pid}`, EC2);
record("On Business the salaried fee is 10,000 rupees", businessProfile.status === 200 && businessProfile.text.includes("10,000") && !businessProfile.text.includes(S1.phone));

// ---------------------------------------------------------------- The worker stays in control of being listed
await act("/profile", "updateCandidateProfile", { headline: "E2E Electrician", summary: "House wiring and repairs.", skills: "Wiring, Solar", experienceYears: "6", workType: "DAILY_WAGE" }, C);
record("A worker who hides their profile leaves the search", !(await get("/candidates?q=E2E+Electrician", EC2)).text.includes(`/candidates/${PID}`));
expectText("A hidden worker cannot be unlocked", await act(`/candidates/${PID}`, "requestUnlock", { profileId: PID, reference: "" }, EC2), /no longer available/);
record("The employer who already paid keeps the contact", (await get("/contacts", EC)).text.includes(PHONE));
const workerAfter = await get("/dashboard", C);
record("The worker dashboard never shows employer contact or billing links", workerAfter.status === 200 && !/href="\/(billing|pricing|contacts)"/.test(workerAfter.text));

// ---------------------------------------------------------------- Two accounts on one email still work
record("The add-account page renders", (await get("/account/add", C)).text.includes("Add an employer account"));
expectText("Adding an account needs the current password", await act("/account/add", "addAccount", { businessName: "Dual Traders", currentPassword: "wrongpass1" }, C), /current password/i);
const dualAdded = await act("/account/add", "addAccount", { businessName: "Dual Traders", currentPassword: "workerpass1" }, C);
record("Adding an employer account signs into it", Boolean(dualAdded.cookie) && (await one(`select count(*)::int as n from "User" where email = $1`, [W])).n === 2, dualAdded.redirect);
const dualPage = await get("/dashboard", dualAdded.cookie);
record("The employer account offers the worker search and a switch back", dualPage.text.includes("Switch to worker account") && dualPage.text.includes('href="/candidates"'));
const dualSwitch = await act("/dashboard", "switchAccount", {}, dualAdded.cookie);
record("Switching opens the worker account", Boolean(dualSwitch.cookie) && (await get("/dashboard", dualSwitch.cookie)).text.includes("Switch to employer account"));

// ---------------------------------------------------------------- Sessions and access
expectRedirect("Workers cannot open the admin console", await get("/admin", C), /\/dashboard/);
expectRedirect("Employers cannot open the admin console", await get("/admin", EC), /\/dashboard/);
expectText("Wrong password is refused", await act("/login", "login", { email: E, password: "not-the-password" }), /"error"/);
const relogin = await act("/login", "login", { email: E, password: "employer1" });
expectRedirect("The employer can log in again", relogin, /^\/dashboard/);
record("Session cookie is HttpOnly and SameSite=Lax", /HttpOnly/i.test(adminLogin.rawCookie) && /SameSite=lax/i.test(adminLogin.rawCookie), adminLogin.rawCookie);
const logout = await act("/dashboard", "logout", {}, C);
record("Logout clears the session cookie", logout.cleared, `${logout.status} ${logout.redirect}`);

await db.end();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} end-to-end checks passed.`);
process.exit(failed.length ? 1 : 0);
