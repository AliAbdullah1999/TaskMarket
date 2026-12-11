import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { getCandidateApplicationAllowance } from "../lib/entitlements";
import type { QuestionInput } from "../lib/screening-rules";
import { exportAccountData } from "../lib/services/accounts";
import {
  reconsiderApplicationForEmployer,
  submitApplication,
  updateApplicationStatusForEmployer,
} from "../lib/services/applications";
import { createJobForEmployer, updateJobForEmployer } from "../lib/services/jobs";
import { runDailyMaintenance } from "../lib/services/maintenance";
import { parseQuestionsField, validateQuestions } from "../lib/services/screening";
import { activateMembership, createJob, createUser, prisma, rejectsWith, resetDb, validJobInput } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

function question(overrides: Partial<QuestionInput> = {}): QuestionInput {
  return { type: "SHORT_TEXT", prompt: "Why do you want this role?", required: true, options: [], knockoutAction: "NONE", acceptedAnswers: [], ...overrides };
}

function licence(knockoutAction: string): QuestionInput {
  return question({ type: "YES_NO", prompt: "Do you hold a valid driving licence?", knockoutAction, acceptedAnswers: ["Yes"] });
}

const shift = question({ type: "SINGLE_CHOICE", prompt: "Which shift do you prefer?", options: ["Morning", "Evening", "Night"] });
const tools = question({ type: "MULTIPLE_CHOICE", prompt: "Which tools have you used?", required: false, options: ["Excel", "SAP", "QuickBooks"] });

async function employerWithJob(questions: QuestionInput[], growth = false) {
  const employer = await createUser("EMPLOYER");
  if (growth) await activateMembership(employer.id, "EMPLOYER_GROWTH");
  const job = await createJobForEmployer(employer, { ...validJobInput(), questions });
  const saved = await prisma.jobQuestion.findMany({ where: { jobId: job.id }, orderBy: { position: "asc" } });
  return { employer, job, saved };
}

/** A job with one auto-reject knockout, created directly so plan limits do not get in the way. */
async function knockoutJob(employerId: string, title: string) {
  const job = await createJob(employerId, { title });
  const q = await prisma.jobQuestion.create({
    data: { jobId: job.id, position: 0, type: "YES_NO", prompt: "Do you hold a valid driving licence?", knockoutAction: "REJECT", acceptedAnswers: ["Yes"] },
  });
  return { job, questionId: q.id };
}

describe("validating screening questions", () => {
  test("accepts each question type and trims what the employer typed", () => {
    const [first, second] = validateQuestions([
      question({ prompt: "  Why do you want this role?  " }),
      question({ type: "SINGLE_CHOICE", prompt: "Which shift do you prefer?", options: [" Morning ", "", "Evening"], knockoutAction: "FLAG", acceptedAnswers: ["Morning", "Unknown"] }),
    ]);
    assert.equal(first.prompt, "Why do you want this role?");
    assert.deepEqual(second.options, ["Morning", "Evening"]);
    assert.deepEqual(second.acceptedAnswers, ["Morning"]);
  });

  test("rejects malformed questions", async () => {
    const bad: [QuestionInput, RegExp][] = [
      [question({ type: "ESSAY" }), /question type/],
      [question({ prompt: "Hm?" }), /between 5 and 300/],
      [question({ type: "SINGLE_CHOICE", options: ["Only one"] }), /between 2 and 10 options/],
      [question({ type: "SINGLE_CHOICE", options: ["Same", "same"] }), /must be different/],
      [question({ knockoutAction: "FLAG", acceptedAnswers: ["x"] }), /only available for yes\/no/],
      [question({ type: "MULTIPLE_CHOICE", options: ["A", "B"], knockoutAction: "FLAG", acceptedAnswers: ["A"] }), /only available for yes\/no/],
      [question({ type: "YES_NO", knockoutAction: "FLAG", acceptedAnswers: [] }), /at least one answer that passes/],
      [question({ type: "YES_NO", knockoutAction: "FLAG", acceptedAnswers: ["Yes", "No"] }), /must not pass/],
      [question({ type: "YES_NO", required: false, knockoutAction: "FLAG", acceptedAnswers: ["Yes"] }), /must be required/],
      [question({ type: "YES_NO", knockoutAction: "DELETE", acceptedAnswers: ["Yes"] }), /knockout answer/],
    ];
    for (const [input, pattern] of bad) {
      await rejectsWith(Promise.resolve().then(() => validateQuestions([input])), pattern);
    }
    await rejectsWith(Promise.resolve().then(() => validateQuestions(Array.from({ length: 11 }, () => question()))), /at most 10/);
  });

  test("the form field is parsed defensively", async () => {
    assert.equal(parseQuestionsField(null), undefined);
    assert.deepEqual(parseQuestionsField("[]"), []);
    assert.deepEqual(parseQuestionsField('[{"type":"YES_NO","prompt":5,"options":"x","required":"yes"}]'), [
      { type: "YES_NO", prompt: "", required: false, options: [], knockoutAction: "NONE", acceptedAnswers: [] },
    ]);
    await rejectsWith(Promise.resolve().then(() => parseQuestionsField("{not json")), /could not be read/);
    await rejectsWith(Promise.resolve().then(() => parseQuestionsField('{"a":1}')), /could not be read/);
  });
});

describe("saving questions with a job", () => {
  test("questions are stored in order when the job is published", async () => {
    const { saved } = await employerWithJob([question(), shift, licence("FLAG")]);
    assert.deepEqual(saved.map((q) => [q.position, q.type]), [[0, "SHORT_TEXT"], [1, "SINGLE_CHOICE"], [2, "YES_NO"]]);
    assert.deepEqual(saved[1].options, ["Morning", "Evening", "Night"]);
    assert.deepEqual([saved[2].knockoutAction, saved[2].acceptedAnswers], ["FLAG", ["Yes"]]);
  });

  test("the free plan allows 3 questions and flag-only knockouts", async () => {
    const employer = await createUser("EMPLOYER");
    const four = [question(), question({ prompt: "Second question?" }), question({ prompt: "Third question?" }), question({ prompt: "Fourth question?" })];
    await rejectsWith(createJobForEmployer(employer, { ...validJobInput(), questions: four }), /free plan allows 3/);
    await rejectsWith(createJobForEmployer(employer, { ...validJobInput(), questions: [licence("REJECT")] }), /part of Employer Growth/);
    // A failed publish leaves nothing behind, so the single free listing is still available.
    assert.equal(await prisma.job.count(), 0);
    await createJobForEmployer(employer, { ...validJobInput(), questions: [licence("FLAG")] });
    assert.equal(await prisma.jobQuestion.count(), 1);
  });

  test("Employer Growth allows 10 questions and automatic rejection", async () => {
    const ten = Array.from({ length: 9 }, (_, i) => question({ prompt: `Screening question number ${i + 1}?` })).concat(licence("REJECT"));
    const { saved } = await employerWithJob(ten, true);
    assert.equal(saved.length, 10);
    assert.equal(saved[9].knockoutAction, "REJECT");
  });

  test("questions can be edited freely until the first application, then they are frozen", async () => {
    const { employer, job } = await employerWithJob([question()]);
    await updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [shift, licence("FLAG")] });
    assert.equal(await prisma.jobQuestion.count({ where: { jobId: job.id } }), 2);
    await updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [] });
    assert.equal(await prisma.jobQuestion.count({ where: { jobId: job.id } }), 0);
    await updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [licence("FLAG")] });

    const candidate = await createUser("CANDIDATE");
    const [q] = await prisma.jobQuestion.findMany({ where: { jobId: job.id } });
    await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [q.id]: ["Yes"] } });

    await rejectsWith(updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [licence("FLAG"), question()] }), /can no longer be changed/);
    await rejectsWith(updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [] }), /can no longer be changed/);
    // Knockout settings are frozen too.
    await rejectsWith(
      updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: [{ ...licence("FLAG"), acceptedAnswers: ["No"] }] }),
      /can no longer be changed/,
    );
    // A failed save changes nothing, including the other fields.
    assert.equal((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).title, validJobInput().title);

    // The rest of the listing stays editable, with the questions omitted or sent back unchanged.
    await updateJobForEmployer(employer, job.id, validJobInput({ title: "Frontend Engineer (Vue)" }));
    await updateJobForEmployer(employer, job.id, { ...validJobInput({ title: "Frontend Engineer (Svelte)" }), questions: [licence("FLAG")] });
    assert.equal((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).title, "Frontend Engineer (Svelte)");
    assert.equal((await prisma.jobQuestion.findFirstOrThrow({ where: { jobId: job.id } })).id, q.id);
  });

  test("a published job keeps its questions after the plan lapses, but new changes follow the free plan", async () => {
    const five = Array.from({ length: 4 }, (_, i) => question({ prompt: `Screening question number ${i + 1}?` })).concat(licence("REJECT"));
    const { employer, job } = await employerWithJob(five, true);
    await prisma.subscription.updateMany({ where: { userId: employer.id }, data: { status: "EXPIRED" } });

    await updateJobForEmployer(employer, job.id, { ...validJobInput({ title: "Frontend Engineer (Vue)" }), questions: five });
    assert.equal(await prisma.jobQuestion.count({ where: { jobId: job.id } }), 5);
    await rejectsWith(updateJobForEmployer(employer, job.id, { ...validJobInput(), questions: five.slice(1) }), /free plan allows 3/);

    // The saved auto-reject rule still applies to new applicants.
    const candidate = await createUser("CANDIDATE");
    const saved = await prisma.jobQuestion.findMany({ where: { jobId: job.id }, orderBy: { position: "asc" } });
    const answers = Object.fromEntries(saved.map((q) => [q.id, [q.type === "YES_NO" ? "No" : "Because I like it"]]));
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers });
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "REJECTED");
  });

  test("another employer cannot change a job's questions", async () => {
    const { job } = await employerWithJob([question()]);
    const intruder = await createUser("EMPLOYER");
    await rejectsWith(updateJobForEmployer(intruder, job.id, { ...validJobInput(), questions: [] }), /does not belong/);
    assert.equal(await prisma.jobQuestion.count({ where: { jobId: job.id } }), 1);
  });
});

describe("answering questions when applying", () => {
  test("answers are stored with the application", async () => {
    const { job, saved } = await employerWithJob([question(), shift, tools]);
    const candidate = await createUser("CANDIDATE");
    const application = await submitApplication(candidate, {
      jobId: job.id,
      coverLetter: "",
      answers: { [saved[0].id]: ["  I enjoy the work.  "], [saved[1].id]: ["Evening"], [saved[2].id]: ["SAP", "Excel"] },
    });
    const stored = await prisma.jobApplication.findUniqueOrThrow({
      where: { id: application.id },
      include: { answers: { orderBy: { question: { position: "asc" } } } },
    });
    assert.equal(stored.status, "SUBMITTED");
    assert.equal(stored.screeningResult, null);
    assert.deepEqual(stored.answers.map((a) => [a.text, a.choices]), [["I enjoy the work.", []], [null, ["Evening"]], [null, ["Excel", "SAP"]]]);
  });

  test("required questions must be answered and optional ones may be skipped", async () => {
    const { job, saved } = await employerWithJob([question(), shift, tools]);
    const candidate = await createUser("CANDIDATE");
    await rejectsWith(submitApplication(candidate, { jobId: job.id, coverLetter: "" }), /Please answer the question: "Why do you want/);
    await rejectsWith(
      submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["   "], [saved[1].id]: ["Evening"] } }),
      /Please answer the question: "Why do you want/,
    );
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["Ready."], [saved[1].id]: ["Night"] } });
    assert.equal(await prisma.applicationAnswer.count({ where: { applicationId: application.id } }), 2);
  });

  test("answers must fit the question", async () => {
    const { job, saved } = await employerWithJob([question(), shift, tools]);
    const candidate = await createUser("CANDIDATE");
    const base = { [saved[0].id]: ["Ready."], [saved[1].id]: ["Night"] };
    const apply = (answers: Record<string, string[]>) => submitApplication(candidate, { jobId: job.id, coverLetter: "", answers });
    await rejectsWith(apply({ ...base, [saved[0].id]: ["x".repeat(301)] }), /300 characters or fewer/);
    await rejectsWith(apply({ ...base, [saved[1].id]: ["Afternoon"] }), /Choose one of the options/);
    await rejectsWith(apply({ ...base, [saved[1].id]: ["Morning", "Night"] }), /Choose one of the options/);
    await rejectsWith(apply({ ...base, [saved[2].id]: ["Excel", "Lotus 1-2-3"] }), /Choose from the options/);
    // An id that is not one of this job's questions means the form is out of date.
    await rejectsWith(apply({ ...base, "some-other-question": ["Yes"] }), /questions for this job have changed/);
    assert.equal(await prisma.jobApplication.count(), 0);
  });
});

describe("knockout questions", () => {
  test("a flag knockout marks the application and leaves it in the normal flow", async () => {
    const { employer, job, saved } = await employerWithJob([licence("FLAG")]);
    const passing = await createUser("CANDIDATE");
    const failing = await createUser("CANDIDATE");
    const ok = await submitApplication(passing, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["Yes"] } });
    const flagged = await submitApplication(failing, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["No"] } });

    const rows = await prisma.jobApplication.findMany({ where: { id: { in: [ok.id, flagged.id] } }, include: { answers: true } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    assert.deepEqual([byId.get(ok.id)!.status, byId.get(ok.id)!.screeningResult, byId.get(ok.id)!.answers[0].knockoutFailed], ["SUBMITTED", "PASSED", false]);
    assert.deepEqual([byId.get(flagged.id)!.status, byId.get(flagged.id)!.screeningResult, byId.get(flagged.id)!.answers[0].knockoutFailed], ["SUBMITTED", "FLAGGED", true]);
    assert.equal(byId.get(flagged.id)!.autoRejectedAt, null);
    // The employer hears about both.
    assert.deepEqual(testOutbox.map((item) => item.to), [employer.email, employer.email]);
  });

  test("an auto-reject knockout rejects at once, silently", async () => {
    const { job, saved } = await employerWithJob([licence("REJECT")], true);
    const candidate = await createUser("CANDIDATE");
    const now = new Date();
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["No"] } }, now);
    const stored = await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } });
    assert.deepEqual([stored.status, stored.screeningResult], ["REJECTED", "AUTO_REJECTED"]);
    assert.equal(stored.autoRejectedAt?.getTime(), now.getTime());
    assert.equal(stored.autoRejectionEmailSentAt, null);
    // Neither the employer nor the candidate is emailed when it happens.
    assert.equal(testOutbox.length, 0);
    // The result returned to the form says nothing about the outcome.
    assert.deepEqual(Object.keys(application).sort(), ["id", "jobId"]);
    await rejectsWith(submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["Yes"] } }), /already applied/);
  });

  test("auto-rejected applications do not use up the free monthly limit", async () => {
    const employer = await createUser("EMPLOYER");
    const candidate = await createUser("CANDIDATE");
    for (let i = 0; i < 3; i += 1) {
      const { job, questionId } = await knockoutJob(employer.id, `Driver role number ${i + 1}`);
      await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [questionId]: ["No"] } });
    }
    let allowance = await getCandidateApplicationAllowance(prisma, candidate.id);
    assert.deepEqual([allowance.used, allowance.remaining], [0, 3]);

    for (let i = 0; i < 3; i += 1) {
      const job = await createJob(employer.id, { title: `Office role number ${i + 1}` });
      await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    }
    allowance = await getCandidateApplicationAllowance(prisma, candidate.id);
    assert.deepEqual([allowance.used, allowance.canApply], [3, false]);
    // At the limit, even an application that would be screened out is refused first.
    const { job, questionId } = await knockoutJob(employer.id, "Driver role number 4");
    await rejectsWith(submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [questionId]: ["No"] } }), /all 3 free applications/);
  });

  test("the daily run emails the candidate once", async () => {
    const employer = await createUser("EMPLOYER");
    const candidate = await createUser("CANDIDATE");
    const { job, questionId } = await knockoutJob(employer.id, "Delivery Driver (Lahore)");
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [questionId]: ["No"] } });

    const first = await runDailyMaintenance(new Date(Date.now() + 60_000));
    assert.equal(first.autoRejectionEmails, 1);
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email]);
    assert.match(testOutbox[0].subject, /Update on your application for Delivery Driver/);
    assert.match(testOutbox[0].text, /Not selected/);
    assert.ok((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).autoRejectionEmailSentAt);

    const second = await runDailyMaintenance(new Date(Date.now() + 120_000));
    assert.equal(second.autoRejectionEmails, 0);
    assert.equal(testOutbox.length, 1);
  });

  test("applications the employer rejected by hand are not picked up by the daily run", async () => {
    const { employer, job, saved } = await employerWithJob([licence("FLAG")]);
    const candidate = await createUser("CANDIDATE");
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["No"] } });
    await updateApplicationStatusForEmployer(employer, { applicationId: application.id, status: "REJECTED" });
    testOutbox.length = 0;
    assert.equal((await runDailyMaintenance(new Date(Date.now() + 60_000))).autoRejectionEmails, 0);
    assert.equal(testOutbox.length, 0);
  });
});

describe("reconsidering a screened-out application", () => {
  async function screenedOut() {
    const employer = await createUser("EMPLOYER");
    const candidate = await createUser("CANDIDATE");
    const { job, questionId } = await knockoutJob(employer.id, "Delivery Driver (Lahore)");
    const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [questionId]: ["No"] } });
    return { employer, candidate, application };
  }

  test("the employer can put it back under review before the candidate was emailed", async () => {
    const { employer, candidate, application } = await screenedOut();
    await reconsiderApplicationForEmployer(employer, { applicationId: application.id });
    const stored = await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } });
    assert.deepEqual([stored.status, stored.screeningResult, stored.autoRejectedAt], ["REVIEWING", "FLAGGED", null]);
    // No rejection was sent, so there is nothing to correct, and the daily run stays quiet.
    assert.equal((await runDailyMaintenance(new Date(Date.now() + 60_000))).autoRejectionEmails, 0);
    assert.equal(testOutbox.length, 0);
    // It is an ordinary application again, so it counts toward the monthly limit.
    assert.equal((await getCandidateApplicationAllowance(prisma, candidate.id)).used, 1);
    // And it moves through the pipeline as usual.
    await updateApplicationStatusForEmployer(employer, { applicationId: application.id, status: "SHORTLISTED" });
  });

  test("the candidate is told when the rejection email had already gone out", async () => {
    const { employer, candidate, application } = await screenedOut();
    await runDailyMaintenance(new Date(Date.now() + 60_000));
    testOutbox.length = 0;
    await reconsiderApplicationForEmployer(employer, { applicationId: application.id });
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email]);
    assert.match(testOutbox[0].text, /Under review/);
  });

  test("only the job's employer can reconsider, and only screened-out applications", async () => {
    const { employer, candidate, application } = await screenedOut();
    const intruder = await createUser("EMPLOYER");
    await rejectsWith(reconsiderApplicationForEmployer(intruder, { applicationId: application.id }), /not found/);
    await rejectsWith(reconsiderApplicationForEmployer(candidate, { applicationId: application.id }), /Only employers/);
    await rejectsWith(reconsiderApplicationForEmployer(null, { applicationId: application.id }), /log in/);
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "REJECTED");

    // A rejection the employer made by hand stays final.
    const job = await createJob(employer.id, { title: "Office Assistant (Karachi)" });
    const other = await createUser("CANDIDATE");
    const manual = await submitApplication(other, { jobId: job.id, coverLetter: "" });
    await updateApplicationStatusForEmployer(employer, { applicationId: manual.id, status: "REJECTED" });
    await rejectsWith(reconsiderApplicationForEmployer(employer, { applicationId: manual.id }), /not rejected by a screening question/);
  });
});

describe("data rights", () => {
  test("the candidate's export includes their answers but not the knockout rules", async () => {
    const { employer, job, saved } = await employerWithJob([licence("FLAG")]);
    const candidate = await createUser("CANDIDATE");
    await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["No"] } });

    const mine = JSON.stringify(await exportAccountData(candidate));
    assert.match(mine, /Do you hold a valid driving licence\?/);
    assert.match(mine, /"choices":\["No"\]/);
    assert.doesNotMatch(mine, /knockout|acceptedAnswers|screeningResult/);

    const theirs = JSON.stringify(await exportAccountData(employer));
    assert.match(theirs, /"knockoutAction":"FLAG"/);
  });

  test("deleting the job removes its questions and answers", async () => {
    const { job, saved } = await employerWithJob([licence("FLAG")]);
    const candidate = await createUser("CANDIDATE");
    await submitApplication(candidate, { jobId: job.id, coverLetter: "", answers: { [saved[0].id]: ["Yes"] } });
    await prisma.job.delete({ where: { id: job.id } });
    assert.equal(await prisma.jobQuestion.count(), 0);
    assert.equal(await prisma.applicationAnswer.count(), 0);
  });
});
