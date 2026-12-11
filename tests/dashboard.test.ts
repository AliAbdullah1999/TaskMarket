import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { submitApplication, updateApplicationStatusForEmployer } from "../lib/services/applications";
import { getCandidateDashboard, getEmployerDashboard, pktDayKey, TREND_DAYS } from "../lib/services/dashboard";
import { acceptInterviewSlot, listInterviews, proposeInterview, proposeOtherTimes } from "../lib/services/interviews";
import { sendMessage } from "../lib/services/messages";
import { saveCandidateProfile } from "../lib/services/profiles";
import { addDays, toPktDateTimeInput } from "../lib/time";
import { activateMembership, createJob, createUser, prisma, resetDb } from "./helpers";

beforeEach(resetDb);
after(() => prisma.$disconnect());

const interview = (applicationId: string, days: number) => ({ applicationId, slots: [toPktDateTimeInput(addDays(new Date(), days))], mode: "VIDEO", durationMinutes: 30, location: "https://meet.example/x", note: "" });

describe("dashboard day buckets", () => {
  test("a day is the calendar day in Pakistan", () => {
    assert.equal(pktDayKey(new Date("2026-12-10T18:59:00Z")), "2026-12-10");
    assert.equal(pktDayKey(new Date("2026-12-10T19:00:00Z")), "2026-12-11");
  });
});

describe("candidate dashboard", () => {
  test("counts applications by status, interviews, messages and profile steps", async () => {
    const employer = await createUser("EMPLOYER");
    const me = await createUser("CANDIDATE");
    await activateMembership(me.id, "CANDIDATE_PRO");
    const jobs = await Promise.all([1, 2, 3].map((n) => createJob(employer.id, { title: `Role number ${n}` })));
    const apps = [];
    for (const job of jobs) apps.push(await submitApplication(me, { jobId: job.id, coverLetter: "" }));
    await updateApplicationStatusForEmployer(employer, { applicationId: apps[1].id, status: "SHORTLISTED" });
    await updateApplicationStatusForEmployer(employer, { applicationId: apps[2].id, status: "REJECTED" });

    // One interview waiting for my answer, one confirmed.
    await proposeInterview(employer, interview(apps[0].id, 3));
    const { id } = await proposeInterview(employer, interview(apps[1].id, 5));
    const [proposed] = await listInterviews(apps[1].id);
    await acceptInterviewSlot(me, { interviewId: id, slotId: proposed.slots[0].id });
    await sendMessage(employer, { applicationId: apps[0].id, body: "Hello" });
    await sendMessage(employer, { applicationId: apps[0].id, body: "Are you there?" });
    await saveCandidateProfile(me, { headline: "Analyst", summary: "", skills: "SQL, Excel", experienceYears: 2, isPublic: true });

    const data = await getCandidateDashboard(me.id);
    assert.deepEqual([data.pipeline.total, data.pipeline.open, data.pipeline.counts.SUBMITTED, data.pipeline.counts.SHORTLISTED, data.pipeline.counts.REJECTED], [3, 2, 1, 1, 1]);
    assert.deepEqual([data.interviews.needAnswer.length, data.interviews.upcoming.length, data.interviews.waitingOnOther.length], [1, 1, 0]);
    assert.equal(data.interviews.upcoming[0].jobTitle, "Role number 2");
    assert.equal(data.unreadMessages, 2);
    assert.deepEqual(data.profile.steps.map((step) => step.done), [true, false, false, true, false]);
    assert.deepEqual([data.profile.done, data.profile.isPublic], [2, true]);
  });

  test("open invitations exclude jobs already applied to and closed jobs", async () => {
    const employer = await createUser("EMPLOYER");
    const me = await createUser("CANDIDATE");
    const [open, applied, closed] = await Promise.all([createJob(employer.id), createJob(employer.id), createJob(employer.id, { status: "CLOSED" })]);
    for (const job of [open, applied, closed]) await prisma.jobInvitation.create({ data: { jobId: job.id, employerId: employer.id, candidateId: me.id } });
    await submitApplication(me, { jobId: applied.id, coverLetter: "" });
    assert.equal((await getCandidateDashboard(me.id)).openInvitations, 1);
  });

  test("shows nothing from other candidates", async () => {
    const employer = await createUser("EMPLOYER");
    const other = await createUser("CANDIDATE");
    const me = await createUser("CANDIDATE");
    const job = await createJob(employer.id);
    const application = await submitApplication(other, { jobId: job.id, coverLetter: "" });
    await proposeInterview(employer, interview(application.id, 2));
    await sendMessage(employer, { applicationId: application.id, body: "Hello" });
    const data = await getCandidateDashboard(me.id);
    assert.deepEqual([data.pipeline.total, data.unreadMessages, data.interviews.needAnswer.length, data.openInvitations], [0, 0, 0, 0]);
  });
});

describe("employer dashboard", () => {
  test("summarises the pipeline, the daily trend, open jobs and interviews", async () => {
    const now = new Date();
    const employer = await createUser("EMPLOYER");
    const soon = await createJob(employer.id, { title: "Closing soon role", expiresAt: addDays(now, 3) });
    const later = await createJob(employer.id, { title: "Later role", expiresAt: addDays(now, 25) });
    await createJob(employer.id, { title: "Closed role", status: "CLOSED" });
    const candidates = await Promise.all([1, 2, 3].map(() => createUser("CANDIDATE")));
    const a = await submitApplication(candidates[0], { jobId: soon.id, coverLetter: "" });
    const b = await submitApplication(candidates[1], { jobId: soon.id, coverLetter: "" });
    const c = await submitApplication(candidates[2], { jobId: later.id, coverLetter: "" });
    await updateApplicationStatusForEmployer(employer, { applicationId: b.id, status: "SHORTLISTED" });
    // One application two days ago, one 40 days ago.
    await prisma.jobApplication.update({ where: { id: a.id }, data: { createdAt: addDays(now, -2) } });
    await prisma.jobApplication.update({ where: { id: c.id }, data: { createdAt: addDays(now, -40) } });

    // The candidate answered with other times, so it is the employer's turn.
    const { id } = await proposeInterview(employer, interview(b.id, 4));
    await proposeOtherTimes(candidates[1], { interviewId: id, slots: [toPktDateTimeInput(addDays(now, 6))] });
    await sendMessage(employer, { applicationId: a.id, body: "Hello" });
    await sendMessage(candidates[0], { applicationId: a.id, body: "Hi, thanks" });

    const data = await getEmployerDashboard(employer.id, now);
    assert.deepEqual([data.pipeline.total, data.pipeline.counts.SUBMITTED, data.pipeline.counts.SHORTLISTED], [3, 2, 1]);
    assert.deepEqual([data.last30, data.previous30], [2, 1]);
    assert.equal(data.trend.length, TREND_DAYS);
    assert.equal(data.trendTotal, 2);
    assert.equal(data.trend.at(-1)!.count, 1);
    assert.equal(data.trend.at(-3)!.count, 1);
    assert.deepEqual(data.jobs.map((job) => job.title), ["Closing soon role", "Later role"]);
    assert.deepEqual([data.jobs[0].applicants, data.jobs[0].unreviewed, data.jobs[0].shortlisted, data.jobs[0].daysLeft, data.jobs[0].expiringSoon], [2, 1, 1, 3, true]);
    assert.deepEqual(data.expiringSoon.map((job) => job.title), ["Closing soon role"]);
    assert.equal(data.interviews.needAnswer.length, 1);
    assert.equal(data.interviews.needAnswer[0].withName, (await prisma.user.findUniqueOrThrow({ where: { id: candidates[1].id } })).fullName);
    assert.equal(data.unreadMessages, 1);
  });

  test("shows nothing from other employers", async () => {
    const other = await createUser("EMPLOYER");
    const me = await createUser("EMPLOYER");
    const candidate = await createUser("CANDIDATE");
    const job = await createJob(other.id);
    await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
    const data = await getEmployerDashboard(me.id);
    assert.deepEqual([data.pipeline.total, data.jobs.length, data.trendTotal, data.last30, data.unreadMessages], [0, 0, 0, 0, 0]);
  });
});
