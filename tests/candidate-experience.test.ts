import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { getCandidateApplicationAllowance } from "../lib/entitlements";
import { exportAccountData } from "../lib/services/accounts";
import {
  getReusableApplicationContent,
  submitApplication,
  updateApplicationStatusForEmployer,
  withdrawApplication,
} from "../lib/services/applications";
import {
  deleteCandidateDocument,
  getApplicantDocumentFile,
  getOwnDocumentFile,
  listCandidateDocuments,
  saveCandidateDocument,
} from "../lib/services/documents";
import { createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const pdf = (text = "hello") => new Uint8Array(Buffer.from(`%PDF-1.4 ${text}`, "latin1"));

async function setup() {
  const employer = await createUser("EMPLOYER");
  const candidate = await createUser("CANDIDATE");
  const job = await createJob(employer.id);
  return { employer, candidate, job };
}

describe("withdrawing an application", () => {
  test("a candidate can withdraw an open application and the employer is told", async () => {
    const { employer, candidate, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    testOutbox.length = 0;
    await withdrawApplication(candidate, { applicationId: application.id });
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "WITHDRAWN");
    assert.deepEqual(testOutbox.map((item) => item.to), [employer.email]);
    assert.match(testOutbox[0].subject, /Application withdrawn/);
  });

  test("withdrawing is final: no second withdrawal, no re-application, no status change, and it still counts", async () => {
    const { employer, candidate, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    await withdrawApplication(candidate, { applicationId: application.id });
    await rejectsWith(withdrawApplication(candidate, { applicationId: application.id }), /can no longer be withdrawn/);
    await rejectsWith(submitApplication(candidate, { jobId: job.id, coverLetter: "" }), /already applied/);
    await rejectsWith(updateApplicationStatusForEmployer(employer, { applicationId: application.id, status: "SHORTLISTED" }), /finalised/);
    assert.equal((await getCandidateApplicationAllowance(prisma, candidate.id)).used, 1);
  });

  test("applications with a final decision cannot be withdrawn", async () => {
    const { employer, candidate, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    await updateApplicationStatusForEmployer(employer, { applicationId: application.id, status: "HIRED" });
    await rejectsWith(withdrawApplication(candidate, { applicationId: application.id }), /can no longer be withdrawn/);
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "HIRED");
  });

  test("only the candidate who applied can withdraw", async () => {
    const { employer, candidate, job } = await setup();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    const stranger = await createUser("CANDIDATE");
    await rejectsWith(withdrawApplication(stranger, { applicationId: application.id }), /not found/);
    await rejectsWith(withdrawApplication(employer, { applicationId: application.id }), /Only candidates/);
    await rejectsWith(withdrawApplication(null, { applicationId: application.id }), /log in/);
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "SUBMITTED");
  });
});

describe("extra documents", () => {
  test("a candidate can keep up to five PDFs", async () => {
    const { candidate } = await setup();
    for (let i = 1; i <= 5; i += 1) {
      await saveCandidateDocument(candidate, { label: `Certificate ${i}`, fileName: `C:\\docs\\cert ${i}.pdf`, bytes: pdf() });
    }
    await rejectsWith(saveCandidateDocument(candidate, { label: "One too many", fileName: "x.pdf", bytes: pdf() }), /up to 5 documents/);
    const documents = await listCandidateDocuments(candidate.id);
    assert.deepEqual(documents.map((document) => document.label), ["Certificate 1", "Certificate 2", "Certificate 3", "Certificate 4", "Certificate 5"]);
    assert.equal(documents[0].fileName, "cert 1.pdf");
    // The list never carries file contents.
    assert.equal("data" in documents[0], false);
  });

  test("uploads are validated by content, size and name", async () => {
    const { employer, candidate } = await setup();
    await rejectsWith(saveCandidateDocument(candidate, { label: "Photo", fileName: "photo.pdf", bytes: new Uint8Array(Buffer.from("GIF89a...")) }), /must be PDF files/);
    await rejectsWith(saveCandidateDocument(candidate, { label: "Big", fileName: "big.pdf", bytes: new Uint8Array(2 * 1024 * 1024 + 1) }), /2 MB or smaller/);
    await rejectsWith(saveCandidateDocument(candidate, { label: "Empty", fileName: "e.pdf", bytes: new Uint8Array(0) }), /Choose a PDF/);
    await rejectsWith(saveCandidateDocument(candidate, { label: "x", fileName: "x.pdf", bytes: pdf() }), /between 2 and 60/);
    await rejectsWith(saveCandidateDocument(employer, { label: "Nope", fileName: "x.pdf", bytes: pdf() }), /Only candidate/);
    await rejectsWith(saveCandidateDocument(null, { label: "Nope", fileName: "x.pdf", bytes: pdf() }), /log in/);
    assert.equal(await prisma.candidateDocument.count(), 0);
  });

  test("an employer can download only documents attached to an application to their job", async () => {
    const { employer, candidate, job } = await setup();
    const shared = await saveCandidateDocument(candidate, { label: "Degree", fileName: "degree.pdf", bytes: pdf("degree") });
    const kept = await saveCandidateDocument(candidate, { label: "Portfolio", fileName: "portfolio.pdf", bytes: pdf("portfolio") });
    const stranger = await createUser("CANDIDATE");
    const foreign = await saveCandidateDocument(stranger, { label: "Not mine", fileName: "n.pdf", bytes: pdf() });

    // Someone else's document id in the form is silently dropped.
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", documentIds: [shared.id, shared.id, foreign.id, "missing"] });
    assert.deepEqual(await prisma.applicationDocument.findMany({ where: { applicationId: application.id } }), [{ applicationId: application.id, documentId: shared.id }]);

    const file = await getApplicantDocumentFile(employer, application.id, shared.id);
    assert.equal(Buffer.from(file!.data).toString("latin1"), "%PDF-1.4 degree");
    assert.equal(await getApplicantDocumentFile(employer, application.id, kept.id), null);
    assert.equal(await getApplicantDocumentFile(employer, application.id, foreign.id), null);
    const otherEmployer = await createUser("EMPLOYER");
    assert.equal(await getApplicantDocumentFile(otherEmployer, application.id, shared.id), null);
    assert.equal(await getApplicantDocumentFile(candidate, application.id, shared.id), null);
    assert.equal(await getApplicantDocumentFile(null, application.id, shared.id), null);

    // The owner can always download their own, and nobody else's.
    assert.ok(await getOwnDocumentFile(candidate, kept.id));
    assert.equal(await getOwnDocumentFile(stranger, kept.id), null);
    assert.equal(await getOwnDocumentFile(employer, kept.id), null);
  });

  test("access ends when the candidate withdraws or removes the document", async () => {
    const { employer, candidate, job } = await setup();
    const first = await saveCandidateDocument(candidate, { label: "Degree", fileName: "degree.pdf", bytes: pdf() });
    const second = await saveCandidateDocument(candidate, { label: "Reference", fileName: "ref.pdf", bytes: pdf() });
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", documentIds: [first.id, second.id] });

    const stranger = await createUser("CANDIDATE");
    await rejectsWith(deleteCandidateDocument(stranger, { documentId: first.id }), /not found/);
    await deleteCandidateDocument(candidate, { documentId: first.id });
    assert.equal(await getApplicantDocumentFile(employer, application.id, first.id), null);
    assert.ok(await getApplicantDocumentFile(employer, application.id, second.id));

    await withdrawApplication(candidate, { applicationId: application.id });
    assert.equal(await getApplicantDocumentFile(employer, application.id, second.id), null);
  });

  test("the export lists documents without their contents, and deleting the account removes them", async () => {
    const { candidate } = await setup();
    await saveCandidateDocument(candidate, { label: "Degree certificate", fileName: "degree.pdf", bytes: pdf("secret-content") });
    const exported = JSON.stringify(await exportAccountData(candidate));
    assert.match(exported, /Degree certificate/);
    assert.doesNotMatch(exported, /secret-content/);
    await prisma.user.delete({ where: { id: candidate.id } });
    assert.equal(await prisma.candidateDocument.count(), 0);
  });
});

describe("re-using earlier applications", () => {
  test("offers the latest cover letter and matching answers", async () => {
    const { employer, candidate } = await setup();
    const makeJob = async (title: string, options: string[]) => {
      const job = await createJob(employer.id, { title });
      const why = await prisma.jobQuestion.create({ data: { jobId: job.id, position: 0, type: "LONG_TEXT", prompt: "Why do you want this role?" } });
      const licence = await prisma.jobQuestion.create({ data: { jobId: job.id, position: 1, type: "YES_NO", prompt: "Do you hold a valid driving licence?" } });
      const shift = await prisma.jobQuestion.create({ data: { jobId: job.id, position: 2, type: "MULTIPLE_CHOICE", prompt: "Which shifts can you work?", options, required: false } });
      return { job, why, licence, shift };
    };
    const first = await makeJob("First role with questions", ["Morning", "Evening", "Night"]);
    await submitApplication(candidate, {
      jobId: first.job.id,
      coverLetter: "My first letter.",
      answers: { [first.why.id]: ["I like the team."], [first.licence.id]: ["Yes"], [first.shift.id]: ["Morning", "Night"] },
    });

    const second = await makeJob("Second role with questions", ["Morning", "Evening"]);
    // Same wording but a different type must not be pre-filled.
    const retyped = await prisma.jobQuestion.create({ data: { jobId: second.job.id, position: 3, type: "SHORT_TEXT", prompt: "Do you hold a valid driving licence?" } });
    const fresh = await prisma.jobQuestion.create({ data: { jobId: second.job.id, position: 4, type: "SHORT_TEXT", prompt: "What is your notice period?" } });
    const questions = await prisma.jobQuestion.findMany({ where: { jobId: second.job.id }, orderBy: { position: "asc" } });

    const reusable = await getReusableApplicationContent(candidate.id, questions);
    assert.equal(reusable.coverLetter, "My first letter.");
    assert.deepEqual(reusable.answers, {
      [second.why.id]: ["I like the team."],
      [second.licence.id]: ["Yes"],
      // "Night" is not offered by the new job, so only "Morning" carries over.
      [second.shift.id]: ["Morning"],
    });
    assert.equal(retyped.id in reusable.answers, false);
    assert.equal(fresh.id in reusable.answers, false);

    // Another candidate gets nothing of this.
    const stranger = await createUser("CANDIDATE");
    assert.deepEqual(await getReusableApplicationContent(stranger.id, questions), { coverLetter: "", answers: {} });
  });
});
