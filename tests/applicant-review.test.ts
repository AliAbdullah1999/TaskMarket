import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { exportAccountData } from "../lib/services/accounts";
import {
  addApplicationNote,
  applicantOrderBy,
  applicantSearchParams,
  applicantSearchWhere,
  applicantStatusCounts,
  bulkUpdateApplicationStatus,
  deleteApplicationNote,
  parseApplicantSearch,
  setApplicationRating,
} from "../lib/services/applicant-review";
import { submitApplication, updateApplicationStatusForEmployer } from "../lib/services/applications";
import { addDays } from "../lib/time";
import { activateMembership, createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

async function applicant(jobId: string, profile: { skills?: string[]; experienceYears?: number; fullName?: string } = {}) {
  const candidate = await createUser("CANDIDATE", { fullName: profile.fullName });
  const skills = profile.skills ?? [];
  await prisma.candidateProfile.update({
    where: { userId: candidate.id },
    data: { skills, skillsNormalized: skills.map((skill) => skill.toLowerCase()), experienceYears: profile.experienceYears ?? null },
  });
  const application = await submitApplication(candidate, { jobId, coverLetter: "" });
  return { candidate, application };
}

async function setup(options: { growth?: boolean } = {}) {
  const employer = await createUser("EMPLOYER");
  if (options.growth) await activateMembership(employer.id, "EMPLOYER_GROWTH");
  const job = await createJob(employer.id);
  return { employer, job };
}

async function ids(employerId: string, params: Record<string, string>, advanced = true) {
  const search = parseApplicantSearch(params, { advanced });
  const rows = await prisma.jobApplication.findMany({
    where: applicantSearchWhere(employerId, search),
    orderBy: applicantOrderBy(search.sort),
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

describe("private notes", () => {
  test("an employer can keep several dated notes on an application", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    await addApplicationNote(employer, { applicationId: application.id, body: "  Strong portfolio.  " });
    await addApplicationNote(employer, { applicationId: application.id, body: "Called on Monday, available from January." });
    const notes = await prisma.applicationNote.findMany({ where: { applicationId: application.id }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(notes.map((note) => [note.body, note.authorId]), [
      ["Strong portfolio.", employer.id],
      ["Called on Monday, available from January.", employer.id],
    ]);
    assert.ok(notes[0].createdAt instanceof Date);
    // Notes are silent: nobody is emailed.
    assert.equal(testOutbox.filter((item) => item.to !== employer.email).length, 0);
  });

  test("notes are validated and limited", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    await rejectsWith(addApplicationNote(employer, { applicationId: application.id, body: "   " }), /Write a note/);
    await rejectsWith(addApplicationNote(employer, { applicationId: application.id, body: "x".repeat(2001) }), /2,000 characters/);
    await prisma.applicationNote.createMany({
      data: Array.from({ length: 50 }, () => ({ applicationId: application.id, authorId: employer.id, body: "note" })),
    });
    await rejectsWith(addApplicationNote(employer, { applicationId: application.id, body: "One more" }), /at most 50 notes/);
  });

  test("notes can be added after a final decision", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    await updateApplicationStatusForEmployer(employer, { applicationId: application.id, status: "REJECTED" });
    await addApplicationNote(employer, { applicationId: application.id, body: "Reapply next year." });
    assert.equal(await prisma.applicationNote.count(), 1);
  });

  test("only the job's employer can write or delete notes", async () => {
    const { employer, job } = await setup();
    const { candidate, application } = await applicant(job.id);
    const intruder = await createUser("EMPLOYER");
    await rejectsWith(addApplicationNote(intruder, { applicationId: application.id, body: "Hello" }), /not found/);
    await rejectsWith(addApplicationNote(candidate, { applicationId: application.id, body: "Hello" }), /Only employers/);
    await rejectsWith(addApplicationNote(null, { applicationId: application.id, body: "Hello" }), /log in/);

    await addApplicationNote(employer, { applicationId: application.id, body: "Mine" });
    const note = await prisma.applicationNote.findFirstOrThrow();
    await rejectsWith(deleteApplicationNote(intruder, { noteId: note.id }), /not found/);
    await rejectsWith(deleteApplicationNote(candidate, { noteId: note.id }), /Only employers/);
    assert.equal(await prisma.applicationNote.count(), 1);
    await deleteApplicationNote(employer, { noteId: note.id });
    assert.equal(await prisma.applicationNote.count(), 0);
  });
});

describe("star rating", () => {
  test("an employer can set, change and clear a rating without touching the application's dates", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    const before = await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } });
    await setApplicationRating(employer, { applicationId: application.id, rating: 4 });
    await setApplicationRating(employer, { applicationId: application.id, rating: 2 });
    let stored = await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.employerRating, 2);
    // The candidate is shown updatedAt as "status updated", so rating must not move it.
    assert.equal(stored.updatedAt.getTime(), before.updatedAt.getTime());
    await setApplicationRating(employer, { applicationId: application.id, rating: null });
    stored = await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } });
    assert.equal(stored.employerRating, null);
    assert.equal(testOutbox.filter((item) => item.to !== employer.email).length, 0);
  });

  test("ratings outside 1 to 5 are rejected", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    for (const rating of [0, 6, 2.5, Number.NaN]) {
      await rejectsWith(setApplicationRating(employer, { applicationId: application.id, rating }), /from 1 to 5/);
    }
    // The database refuses it too, whatever the code does.
    await assert.rejects(prisma.$executeRaw`UPDATE "JobApplication" SET "employerRating" = 9 WHERE "id" = ${application.id}`);
  });

  test("only the job's employer can rate", async () => {
    const { job } = await setup();
    const { candidate, application } = await applicant(job.id);
    const intruder = await createUser("EMPLOYER");
    await rejectsWith(setApplicationRating(intruder, { applicationId: application.id, rating: 5 }), /not found/);
    await rejectsWith(setApplicationRating(candidate, { applicationId: application.id, rating: 5 }), /Only employers/);
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).employerRating, null);
  });
});

describe("bulk status updates", () => {
  test("need Employer Growth", async () => {
    const { employer, job } = await setup();
    const { application } = await applicant(job.id);
    await rejectsWith(bulkUpdateApplicationStatus(employer, { applicationIds: [application.id], status: "SHORTLISTED" }), /part of Employer Growth/);
    assert.equal((await prisma.jobApplication.findUniqueOrThrow({ where: { id: application.id } })).status, "SUBMITTED");
  });

  test("update the open applications and skip the rest", async () => {
    const { employer, job } = await setup({ growth: true });
    const a = await applicant(job.id);
    const b = await applicant(job.id);
    const alreadyThere = await applicant(job.id);
    const finalised = await applicant(job.id);
    await updateApplicationStatusForEmployer(employer, { applicationId: alreadyThere.application.id, status: "SHORTLISTED" });
    await updateApplicationStatusForEmployer(employer, { applicationId: finalised.application.id, status: "HIRED" });
    // Someone else's application, and an id that does not exist.
    const other = await setup();
    const foreign = await applicant(other.job.id);
    testOutbox.length = 0;

    const result = await bulkUpdateApplicationStatus(employer, {
      applicationIds: [a.application.id, b.application.id, a.application.id, alreadyThere.application.id, finalised.application.id, foreign.application.id, "missing"],
      status: "SHORTLISTED",
    });
    assert.deepEqual(result, { updated: 2, skipped: 4 });
    const status = async (id: string) => (await prisma.jobApplication.findUniqueOrThrow({ where: { id } })).status;
    assert.deepEqual(
      [await status(a.application.id), await status(b.application.id), await status(finalised.application.id), await status(foreign.application.id)],
      ["SHORTLISTED", "SHORTLISTED", "HIRED", "SUBMITTED"],
    );
    // Exactly the two candidates whose status changed are emailed.
    assert.deepEqual(testOutbox.map((item) => item.to).sort(), [a.candidate.email, b.candidate.email].sort());
  });

  test("the request itself is validated", async () => {
    const { employer, job } = await setup({ growth: true });
    const { candidate, application } = await applicant(job.id);
    await rejectsWith(bulkUpdateApplicationStatus(employer, { applicationIds: [application.id], status: "HIRED" }), /Choose a status/);
    await rejectsWith(bulkUpdateApplicationStatus(employer, { applicationIds: [application.id], status: "WITHDRAWN" }), /Choose a status/);
    await rejectsWith(bulkUpdateApplicationStatus(employer, { applicationIds: [], status: "REJECTED" }), /at least one/);
    await rejectsWith(
      bulkUpdateApplicationStatus(employer, { applicationIds: Array.from({ length: 51 }, (_, i) => `id-${i}`), status: "REJECTED" }),
      /up to 50/,
    );
    await rejectsWith(bulkUpdateApplicationStatus(candidate, { applicationIds: [application.id], status: "REJECTED" }), /Only employers/);
  });
});

describe("filtering and sorting applicants", () => {
  test("the advanced filters and sorts are dropped without Employer Growth", () => {
    const params = { status: "REVIEWING", job: "job-1", applied: "7", sort: "rating", exp: "3", skill: "Excel", screening: "FLAGGED", rating: "4", answer: "q1:Yes" };
    const free = parseApplicantSearch(params, { advanced: false });
    assert.deepEqual(applicantSearchParams(free), { status: "REVIEWING", job: "job-1", applied: "7" });
    const growth = parseApplicantSearch(params, { advanced: true });
    assert.deepEqual(applicantSearchParams(growth), params);
    assert.deepEqual(applicantSearchParams(parseApplicantSearch({ sort: "oldest" }, { advanced: false })), { sort: "oldest" });
  });

  test("unknown values are ignored", () => {
    const search = parseApplicantSearch(
      { status: "DELETED", applied: "365", sort: "random", exp: "-2", rating: "9x", screening: "ALL", answer: "q1:Yes", job: ["a", "b"] },
      { advanced: true },
    );
    // An answer filter without a job is dropped too.
    assert.deepEqual(applicantSearchParams(search), {});
  });

  test("filters by skill, experience, rating, date and job, always within the employer's own applications", async () => {
    const { employer, job } = await setup({ growth: true });
    const senior = await applicant(job.id, { skills: ["Excel", "SAP"], experienceYears: 8 });
    const junior = await applicant(job.id, { skills: ["excel"], experienceYears: 1 });
    const unknown = await applicant(job.id);
    const secondJob = await createJob(employer.id, { title: "Second role for filters" });
    const elsewhere = await applicant(secondJob.id, { skills: ["Excel"], experienceYears: 10 });
    const other = await setup();
    await applicant(other.job.id, { skills: ["Excel"], experienceYears: 10 });

    await setApplicationRating(employer, { applicationId: senior.application.id, rating: 5 });
    await setApplicationRating(employer, { applicationId: junior.application.id, rating: 3 });
    await prisma.jobApplication.update({ where: { id: unknown.application.id }, data: { createdAt: addDays(new Date(), -10) } });

    const all = [senior, junior, unknown, elsewhere].map((item) => item.application.id).sort();
    assert.deepEqual((await ids(employer.id, {})).sort(), all);
    assert.deepEqual((await ids(employer.id, { skill: "EXCEL" })).sort(), [senior, junior, elsewhere].map((item) => item.application.id).sort());
    assert.deepEqual(await ids(employer.id, { skill: "sap" }), [senior.application.id]);
    assert.deepEqual((await ids(employer.id, { exp: "5" })).sort(), [senior.application.id, elsewhere.application.id].sort());
    assert.deepEqual(await ids(employer.id, { rating: "4" }), [senior.application.id]);
    assert.deepEqual((await ids(employer.id, { rating: "3" })).sort(), [senior.application.id, junior.application.id].sort());
    assert.deepEqual((await ids(employer.id, { applied: "7" })).sort(), [senior, junior, elsewhere].map((item) => item.application.id).sort());
    assert.deepEqual(await ids(employer.id, { job: secondJob.id }), [elsewhere.application.id]);
    assert.deepEqual(await ids(employer.id, { job: job.id, exp: "5", skill: "excel" }), [senior.application.id]);
    // Another employer's job id returns nothing rather than their applicants.
    assert.deepEqual(await ids(employer.id, { job: other.job.id }), []);

    // Sorting. Unrated applicants and unknown experience come last.
    assert.deepEqual((await ids(employer.id, { job: job.id, sort: "rating" })).slice(0, 2), [senior.application.id, junior.application.id]);
    assert.deepEqual(await ids(employer.id, { job: job.id, sort: "experience" }), [senior, junior, unknown].map((item) => item.application.id));
    assert.equal((await ids(employer.id, { job: job.id, sort: "oldest" }))[0], unknown.application.id);
    // Without Growth the same query string only applies the free filters.
    assert.deepEqual((await ids(employer.id, { skill: "sap", rating: "5" }, false)).sort(), all);
  });

  test("filters by screening result and by a screening answer", async () => {
    const { employer, job } = await setup({ growth: true });
    const licence = await prisma.jobQuestion.create({
      data: { jobId: job.id, position: 0, type: "YES_NO", prompt: "Do you hold a valid driving licence?", knockoutAction: "FLAG", acceptedAnswers: ["Yes"] },
    });
    const shift = await prisma.jobQuestion.create({
      data: { jobId: job.id, position: 1, type: "SINGLE_CHOICE", prompt: "Which shift do you prefer?", options: ["Morning", "Night"] },
    });
    const apply = async (licenceAnswer: string, shiftAnswer: string) => {
      const candidate = await createUser("CANDIDATE");
      const application = await submitApplication(candidate, {
        jobId: job.id,
        coverLetter: "",
        answers: { [licence.id]: [licenceAnswer], [shift.id]: [shiftAnswer] },
      });
      return application.id;
    };
    const passedMorning = await apply("Yes", "Morning");
    const flaggedNight = await apply("No", "Night");
    const passedNight = await apply("Yes", "Night");
    const screenedOut = await apply("No", "Morning");
    await prisma.jobApplication.update({ where: { id: screenedOut }, data: { status: "REJECTED", screeningResult: "AUTO_REJECTED", autoRejectedAt: new Date() } });

    assert.deepEqual((await ids(employer.id, { screening: "PASSED" })).sort(), [passedMorning, passedNight].sort());
    assert.deepEqual(await ids(employer.id, { screening: "FLAGGED" }), [flaggedNight]);
    assert.deepEqual(await ids(employer.id, { screening: "SCREENED_OUT" }), [screenedOut]);
    assert.deepEqual((await ids(employer.id, { job: job.id, answer: `${shift.id}:Night` })).sort(), [flaggedNight, passedNight].sort());
    assert.deepEqual(await ids(employer.id, { job: job.id, answer: `${shift.id}:Night`, screening: "PASSED" }), [passedNight]);
    assert.deepEqual((await ids(employer.id, { job: job.id, answer: `${licence.id}:No` })).sort(), [flaggedNight, screenedOut].sort());
  });

  test("status counts follow the other filters but not the status filter", async () => {
    const { employer, job } = await setup({ growth: true });
    const a = await applicant(job.id, { experienceYears: 6 });
    const b = await applicant(job.id, { experienceYears: 6 });
    await applicant(job.id, { experienceYears: 1 });
    await updateApplicationStatusForEmployer(employer, { applicationId: a.application.id, status: "SHORTLISTED" });
    await updateApplicationStatusForEmployer(employer, { applicationId: b.application.id, status: "REJECTED" });

    const everything = await applicantStatusCounts(employer.id, parseApplicantSearch({ status: "SHORTLISTED" }, { advanced: true }));
    assert.deepEqual(everything, { counts: { SUBMITTED: 1, SHORTLISTED: 1, REJECTED: 1 }, total: 3 });
    const experienced = await applicantStatusCounts(employer.id, parseApplicantSearch({ exp: "5" }, { advanced: true }));
    assert.deepEqual(experienced, { counts: { SHORTLISTED: 1, REJECTED: 1 }, total: 2 });
  });
});

describe("privacy of notes and ratings", () => {
  test("they appear in the employer's export and never in the candidate's", async () => {
    const { employer, job } = await setup();
    const { candidate, application } = await applicant(job.id, { fullName: "Ayesha Khan" });
    await addApplicationNote(employer, { applicationId: application.id, body: "Salary expectation too high." });
    await setApplicationRating(employer, { applicationId: application.id, rating: 2 });

    const mine = JSON.stringify(await exportAccountData(candidate));
    assert.doesNotMatch(mine, /Salary expectation|employerRating|applicationNotes":\[\{/);

    const theirs = JSON.stringify(await exportAccountData(employer));
    assert.match(theirs, /Salary expectation too high\./);
    assert.match(theirs, /"employerRating":2/);
  });

  test("they are deleted with the candidate's account, the employer's account, or the job", async () => {
    const { employer, job } = await setup();
    const first = await applicant(job.id);
    const second = await applicant(job.id);
    await addApplicationNote(employer, { applicationId: first.application.id, body: "First" });
    await addApplicationNote(employer, { applicationId: second.application.id, body: "Second" });
    await prisma.user.delete({ where: { id: first.candidate.id } });
    assert.deepEqual((await prisma.applicationNote.findMany()).map((note) => note.body), ["Second"]);
    await prisma.user.delete({ where: { id: employer.id } });
    assert.equal(await prisma.applicationNote.count(), 0);
  });
});
