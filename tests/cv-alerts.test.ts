import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { exportAccountData } from "../lib/services/accounts";
import {
  MAX_JOB_ALERTS,
  alertUnsubscribeToken,
  createJobAlert,
  deleteJobAlert,
  getAlertUnsubscribeState,
  listJobAlerts,
  sendJobAlertDigests,
  unsubscribeFromJobAlerts,
} from "../lib/services/alerts";
import { submitApplication } from "../lib/services/applications";
import { CV_MAX_BYTES, cleanCvFileName, cvDownloadResponse, deleteCandidateCv, getApplicantCvFile, getCvSummary, getOwnCvFile, saveCandidateCv } from "../lib/services/cv";
import { runDailyMaintenance } from "../lib/services/maintenance";
import { createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const pdf = (text = "hello") => new TextEncoder().encode(`%PDF-1.7\n${text}\n%%EOF\n`);
const hours = (base: Date, n: number) => new Date(base.getTime() + n * 60 * 60 * 1000);

describe("CV upload", () => {
  test("a candidate can upload, replace and remove a PDF", async () => {
    const candidate = await createUser("CANDIDATE");
    assert.equal(await getCvSummary(candidate.id), null);
    await saveCandidateCv(candidate, { fileName: "My CV.pdf", bytes: pdf("one") });
    await saveCandidateCv(candidate, { fileName: "Better CV.pdf", bytes: pdf("two two") });
    assert.equal(await prisma.candidateCv.count(), 1);
    const summary = await getCvSummary(candidate.id);
    assert.equal(summary?.fileName, "Better CV.pdf");
    assert.equal(summary?.sizeBytes, pdf("two two").byteLength);
    const file = await getOwnCvFile(candidate);
    assert.deepEqual(new Uint8Array(file!.data), pdf("two two"));
    await deleteCandidateCv(candidate);
    assert.equal(await getOwnCvFile(candidate), null);
    await rejectsWith(deleteCandidateCv(candidate), /not uploaded/);
  });

  test("only real PDFs within the size limit are accepted", async () => {
    const candidate = await createUser("CANDIDATE");
    await rejectsWith(saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: new Uint8Array() }), /Choose a PDF/);
    // The name and the browser's reported type are not trusted: the content decides.
    await rejectsWith(saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: new TextEncoder().encode("<html><script>alert(1)</script></html>") }), /must be a PDF/);
    await rejectsWith(saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: new TextEncoder().encode("MZ\u0090\u0000 not a pdf") }), /must be a PDF/);
    const tooBig = new Uint8Array(CV_MAX_BYTES + 1);
    tooBig.set(pdf());
    await rejectsWith(saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: tooBig }), /2 MB or smaller/);
    assert.equal(await prisma.candidateCv.count(), 0);
  });

  test("only candidates can add a CV", async () => {
    const employer = await createUser("EMPLOYER");
    await rejectsWith(saveCandidateCv(employer, { fileName: "cv.pdf", bytes: pdf() }), /Only candidate accounts/);
    await rejectsWith(saveCandidateCv(null, { fileName: "cv.pdf", bytes: pdf() }), /log in/);
  });

  test("file names are reduced to a safe base name", () => {
    assert.equal(cleanCvFileName("C:\\Users\\me\\Docs\\Ali Raza CV (2026).pdf"), "Ali Raza CV (2026).pdf");
    assert.equal(cleanCvFileName("../../etc/passwd"), "passwd.pdf");
    assert.match(cleanCvFileName('evil"\r\nSet-Cookie: x=1.PDF'), /^[\w \-]+\.pdf$/);
    assert.equal(cleanCvFileName(""), "CV.pdf");
    assert.equal(cleanCvFileName("سی وی.pdf"), "سی وی.pdf");
    assert.ok(cleanCvFileName(`${"a".repeat(300)}.pdf`).length <= 84);
  });

  test("downloads are always attachments with a header-safe name", () => {
    const response = cvDownloadResponse({ fileName: "سی وی.pdf", data: pdf() });
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const disposition = response.headers.get("content-disposition") ?? "";
    assert.match(disposition, /^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''%D8/);
  });

  test("the upload limit stops repeated uploads", async () => {
    const candidate = await createUser("CANDIDATE");
    for (let i = 0; i < 10; i += 1) await saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: pdf(String(i)) });
    await rejectsWith(saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: pdf("again") }), /Too many attempts/);
  });
});

describe("who can download a CV", () => {
  async function setup() {
    const candidate = await createUser("CANDIDATE");
    const employer = await createUser("EMPLOYER");
    const otherEmployer = await createUser("EMPLOYER");
    const job = await createJob(employer.id);
    await saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: pdf("mine") });
    return { candidate, employer, otherEmployer, job };
  }

  test("the employer of a job the candidate applied to, when the CV was included", async () => {
    const { candidate, employer, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", includeCv: true });
    const file = await getApplicantCvFile(employer, application.id);
    assert.deepEqual(new Uint8Array(file!.data), pdf("mine"));
  });

  test("nobody else: other employers, candidates, admins and signed-out visitors", async () => {
    const { candidate, otherEmployer, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", includeCv: true });
    assert.equal(await getApplicantCvFile(otherEmployer, application.id), null);
    assert.equal(await getApplicantCvFile(candidate, application.id), null);
    assert.equal(await getApplicantCvFile(await createUser("CANDIDATE"), application.id), null);
    assert.equal(await getApplicantCvFile(await createUser("ADMIN"), application.id), null);
    assert.equal(await getApplicantCvFile(null, application.id), null);
    assert.equal(await getOwnCvFile(otherEmployer), null);
  });

  test("not when the candidate left the CV out, and the choice is per application", async () => {
    const { candidate, employer, job } = await setup();
    const second = await createJob(employer.id, { title: "Second open role here" });
    const without = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    const withCv = await submitApplication(candidate, { jobId: second.id, coverLetter: "", includeCv: true });
    assert.equal(await getApplicantCvFile(employer, without.id), null);
    assert.ok(await getApplicantCvFile(employer, withCv.id));
  });

  test("not after the candidate removes the CV or withdraws", async () => {
    const { candidate, employer, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", includeCv: true });
    await prisma.jobApplication.update({ where: { id: application.id }, data: { status: "WITHDRAWN" } });
    assert.equal(await getApplicantCvFile(employer, application.id), null);
    await prisma.jobApplication.update({ where: { id: application.id }, data: { status: "SUBMITTED" } });
    await deleteCandidateCv(candidate);
    assert.equal(await getApplicantCvFile(employer, application.id), null);
  });

  test("asking to include a CV without having one shares nothing", async () => {
    const candidate = await createUser("CANDIDATE");
    const employer = await createUser("EMPLOYER");
    const job = await createJob(employer.id);
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", includeCv: true });
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).cvShared, false);
    // Uploading later does not share it with an application that did not include it.
    await saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: pdf() });
    assert.equal(await getApplicantCvFile(employer, application.id), null);
  });

  test("the data export lists the CV without the file, and deleting the account removes it", async () => {
    const candidate = await createUser("CANDIDATE");
    await saveCandidateCv(candidate, { fileName: "cv.pdf", bytes: pdf("secret-contents") });
    await createJobAlert(candidate, { keyword: "accountant", category: "", city: "Lahore" });
    const exported = JSON.stringify(await exportAccountData(candidate));
    assert.match(exported, /"fileName":"cv.pdf"/);
    assert.match(exported, /"keyword":"accountant"/);
    assert.ok(!exported.includes("secret-contents") && !exported.includes('"data"'));
    await prisma.user.delete({ where: { id: candidate.id } });
    assert.equal(await prisma.candidateCv.count(), 0);
    assert.equal(await prisma.jobAlert.count(), 0);
  });
});

describe("job alerts", () => {
  test("a candidate can save, list and remove alerts", async () => {
    const candidate = await createUser("CANDIDATE");
    const alert = await createJobAlert(candidate, { keyword: "  Senior   Accountant ", category: "Finance", city: "Lahore" });
    const [saved] = await listJobAlerts(candidate.id);
    assert.equal(saved.keyword, "Senior Accountant");
    assert.equal(saved.category, "Finance");
    await rejectsWith(createJobAlert(candidate, { keyword: "senior accountant", category: "Finance", city: "Lahore" }), /already have an alert/);
    await rejectsWith(deleteJobAlert(await createUser("CANDIDATE"), alert.id), /already been removed/);
    await deleteJobAlert(candidate, alert.id);
    assert.equal((await listJobAlerts(candidate.id)).length, 0);
  });

  test("alerts are validated and limited", async () => {
    const candidate = await createUser("CANDIDATE");
    await rejectsWith(createJobAlert(candidate, { keyword: "x".repeat(101), category: "", city: "" }), /100 characters/);
    await rejectsWith(createJobAlert(candidate, { keyword: "a\u0007b", category: "", city: "" }), /Keyword cannot contain/);
    await rejectsWith(createJobAlert(candidate, { keyword: "", category: "Astrology", city: "" }), /valid job category/);
    await rejectsWith(createJobAlert(candidate, { keyword: "", category: "", city: "Atlantis" }), /valid city/);
    await rejectsWith(createJobAlert(await createUser("EMPLOYER"), { keyword: "x", category: "", city: "" }), /candidate accounts/);
    await rejectsWith(createJobAlert(await createUser("CANDIDATE", { verified: false }), { keyword: "x", category: "", city: "" }), /confirm your email/);
    for (let i = 0; i < MAX_JOB_ALERTS; i += 1) await createJobAlert(candidate, { keyword: `role ${i}`, category: "", city: "" });
    await rejectsWith(createJobAlert(candidate, { keyword: "one more", category: "", city: "" }), /up to 5 job alerts/);
  });

  test("parallel requests cannot exceed the alert limit", async () => {
    const candidate = await createUser("CANDIDATE");
    const results = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => createJobAlert(candidate, { keyword: `role ${i}`, category: "", city: "" })));
    assert.ok(results.some((result) => result.status === "fulfilled"));
    assert.ok((await prisma.jobAlert.count()) <= MAX_JOB_ALERTS);
  });

  test("the daily email lists only new matching jobs, once", async () => {
    const candidate = await createUser("CANDIDATE");
    const employer = await createUser("EMPLOYER");
    const t0 = new Date();
    await createJob(employer.id, { title: "Older Finance Manager role" });
    await createJobAlert(candidate, { keyword: "", category: "Finance", city: "Lahore" }, hours(t0, 1));
    await prisma.job.updateMany({ data: { createdAt: t0 } });
    assert.equal(await sendJobAlertDigests(hours(t0, 2)), 0, "a job posted before the alert is not news");

    const match = await createJob(employer.id, { title: "Junior Accountant wanted now" });
    const applied = await createJob(employer.id, { title: "Accounts Officer already applied" });
    const closed = await createJob(employer.id, { title: "Closed Finance Analyst role", status: "CLOSED" });
    const otherCity = await createJob(employer.id, { title: "Karachi Finance Lead role" });
    await prisma.job.update({ where: { id: otherCity.id }, data: { city: "Karachi" } });
    await prisma.job.updateMany({ where: { id: { in: [match.id, applied.id, closed.id, otherCity.id] } }, data: { createdAt: hours(t0, 3) } });
    await prisma.jobApplication.create({ data: { jobId: applied.id, candidateId: candidate.id, employerId: employer.id } });

    assert.equal(await sendJobAlertDigests(hours(t0, 4)), 1);
    assert.equal(testOutbox.length, 1);
    const email = testOutbox[0];
    assert.equal(email.to, candidate.email);
    assert.match(email.subject, /New job for you: Junior Accountant wanted now/);
    assert.match(email.text, new RegExp(`/jobs/${match.id}`));
    for (const hidden of [applied, closed, otherCity]) assert.ok(!email.text.includes(hidden.id));
    assert.match(email.text, /\/alerts\/unsubscribe\?token=/);

    assert.equal(await sendJobAlertDigests(hours(t0, 5)), 0, "the same job is not emailed twice");
    assert.equal(testOutbox.length, 1);
  });

  test("several alerts produce one email, and overlapping runs do not send twice", async () => {
    const candidate = await createUser("CANDIDATE");
    const employer = await createUser("EMPLOYER");
    const t0 = new Date();
    await createJobAlert(candidate, { keyword: "accountant", category: "", city: "" }, t0);
    await createJobAlert(candidate, { keyword: "", category: "Finance", city: "" }, t0);
    const job = await createJob(employer.id, { title: "Senior Accountant (Finance)" });
    await prisma.job.update({ where: { id: job.id }, data: { createdAt: hours(t0, 1) } });
    const sent = await Promise.all([sendJobAlertDigests(hours(t0, 2)), sendJobAlertDigests(hours(t0, 2))]);
    assert.equal(testOutbox.length, 1);
    assert.equal(sent[0] + sent[1], 1);
    assert.equal(testOutbox[0].text.split(`/jobs/${job.id}`).length - 1, 1, "a job matching two alerts is listed once");
  });

  test("no alert email goes to suspended or unconfirmed accounts, or for suspended employers' jobs", async () => {
    const t0 = new Date();
    const employer = await createUser("EMPLOYER");
    const suspendedEmployer = await createUser("EMPLOYER");
    const active = await createUser("CANDIDATE");
    const suspended = await createUser("CANDIDATE");
    const unconfirmed = await createUser("CANDIDATE");
    for (const member of [active, suspended, unconfirmed]) await createJobAlert(member, { keyword: "", category: "", city: "" }, t0);
    await prisma.user.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });
    await prisma.user.update({ where: { id: unconfirmed.id }, data: { emailVerifiedAt: null } });
    const visible = await createJob(employer.id);
    const hidden = await createJob(suspendedEmployer.id, { title: "Hidden suspended employer job" });
    await prisma.job.updateMany({ data: { createdAt: hours(t0, 1) } });
    await prisma.user.update({ where: { id: suspendedEmployer.id }, data: { status: "SUSPENDED" } });
    const result = await runDailyMaintenance(hours(t0, 2));
    assert.equal(result.jobAlertEmails, 1);
    assert.deepEqual(testOutbox.map((message) => message.to), [active.email]);
    assert.ok(testOutbox[0].text.includes(visible.id) && !testOutbox[0].text.includes(hidden.id));
  });

  test("the stop link removes only that member's alerts and cannot be forged", async () => {
    const candidate = await createUser("CANDIDATE");
    const other = await createUser("CANDIDATE");
    await createJobAlert(candidate, { keyword: "a", category: "", city: "" });
    await createJobAlert(candidate, { keyword: "b", category: "", city: "" });
    await createJobAlert(other, { keyword: "c", category: "", city: "" });
    const token = alertUnsubscribeToken(candidate.id);
    assert.equal(await getAlertUnsubscribeState(token), 2);
    assert.equal(await prisma.jobAlert.count(), 3, "checking the link changes nothing");
    assert.equal(await getAlertUnsubscribeState(`${other.id}.${token.split(".")[1]}`), null);
    assert.equal(await getAlertUnsubscribeState("nonsense"), null);
    await rejectsWith(unsubscribeFromJobAlerts(`${other.id}.${token.split(".")[1]}`), /not valid/);
    assert.equal(await unsubscribeFromJobAlerts(token), 2);
    assert.equal(await prisma.jobAlert.count({ where: { userId: other.id } }), 1);
    assert.equal(await getAlertUnsubscribeState(token), 0);
  });
});
