import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { buildCalendarFile, googleCalendarUrl } from "../lib/calendar";
import { testOutbox } from "../lib/email";
import { exportAccountData } from "../lib/services/accounts";
import { submitApplication, updateApplicationStatusForEmployer, withdrawApplication } from "../lib/services/applications";
import {
  acceptInterviewSlot,
  cancelInterview,
  completeInterview,
  getInterviewForCalendar,
  listInterviews,
  proposeInterview,
  proposeOtherTimes,
} from "../lib/services/interviews";
import { countUnreadMessages, getThread, getThreadSummaries, markThreadRead, sendMessage } from "../lib/services/messages";
import { addDays, parsePktDateTime, toPktDateTimeInput } from "../lib/time";
import { createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

async function setup() {
  const employer = await createUser("EMPLOYER");
  const candidate = await createUser("CANDIDATE");
  const job = await createJob(employer.id, { title: "Payroll Officer (Lahore)" });
  const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
  testOutbox.length = 0;
  return { employer, candidate, job, application };
}

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 15, 6, minutes));
/** A datetime-local value (Pakistan time) some days from now. */
const slot = (days: number, now = new Date()) => toPktDateTimeInput(addDays(now, days));

describe("messaging", () => {
  test("the employer opens the conversation and the candidate can then reply", async () => {
    const { employer, candidate, application } = await setup();
    await rejectsWith(sendMessage(candidate, { applicationId: application.id, body: "Any update?" }), /once the employer sends the first message/);
    await sendMessage(employer, { applicationId: application.id, body: "  Thanks for applying. Are you free this week?  " }, at(0));
    await sendMessage(candidate, { applicationId: application.id, body: "Yes, any afternoon." }, at(1));

    const thread = await getThread(candidate, application.id);
    assert.deepEqual(thread!.messages.map((message) => [message.body, message.mine]), [
      ["Thanks for applying. Are you free this week?", false],
      ["Yes, any afternoon.", true],
    ]);
    assert.equal(thread!.role, "CANDIDATE");
    assert.equal(thread!.blockedReason, null);
  });

  test("only the two participants can read or write", async () => {
    const { employer, application } = await setup();
    await sendMessage(employer, { applicationId: application.id, body: "Hello" });
    const otherEmployer = await createUser("EMPLOYER");
    const otherCandidate = await createUser("CANDIDATE");
    const admin = await createUser("ADMIN");
    for (const outsider of [otherEmployer, otherCandidate, admin, null]) {
      assert.equal(await getThread(outsider, application.id), null);
      assert.equal(await markThreadRead(outsider, application.id), false);
    }
    await rejectsWith(sendMessage(otherEmployer, { applicationId: application.id, body: "Hi" }), /Conversation not found/);
    await rejectsWith(sendMessage(otherCandidate, { applicationId: application.id, body: "Hi" }), /Conversation not found/);
    await rejectsWith(sendMessage(admin, { applicationId: application.id, body: "Hi" }), /Conversation not found/);
    await rejectsWith(sendMessage(null, { applicationId: application.id, body: "Hi" }), /log in/);
    assert.equal(await prisma.applicationMessage.count(), 1);
  });

  test("messages are validated and rate limited", async () => {
    const { employer, application } = await setup();
    await rejectsWith(sendMessage(employer, { applicationId: application.id, body: "   " }), /Write a message/);
    await rejectsWith(sendMessage(employer, { applicationId: application.id, body: "x".repeat(2001) }), /2,000 characters/);
    for (let i = 0; i < 30; i += 1) await sendMessage(employer, { applicationId: application.id, body: `Message ${i}` });
    await rejectsWith(sendMessage(employer, { applicationId: application.id, body: "One more" }), /Too many attempts/);
  });

  test("unread counts and read receipts follow who has opened the thread", async () => {
    const { employer, candidate, application } = await setup();
    await sendMessage(employer, { applicationId: application.id, body: "First" }, at(0));
    await sendMessage(employer, { applicationId: application.id, body: "Second" }, at(1));

    assert.deepEqual(await getThreadSummaries(candidate.id, [application.id]), { [application.id]: { total: 2, unread: 2 } });
    assert.deepEqual(await getThreadSummaries(employer.id, [application.id]), { [application.id]: { total: 2, unread: 0 } });
    assert.equal(await countUnreadMessages(candidate), 2);
    assert.equal(await countUnreadMessages(employer), 0);
    assert.deepEqual((await getThread(employer, application.id))!.messages.map((message) => message.seen), [false, false]);

    await markThreadRead(candidate, application.id, at(2));
    assert.equal(await countUnreadMessages(candidate), 0);
    assert.deepEqual((await getThread(employer, application.id))!.messages.map((message) => message.seen), [true, true]);

    await sendMessage(candidate, { applicationId: application.id, body: "Reply" }, at(3));
    assert.deepEqual(await getThreadSummaries(employer.id, [application.id]), { [application.id]: { total: 3, unread: 1 } });
    assert.deepEqual(await getThreadSummaries(employer.id, []), {});
  });

  test("the other side is emailed once per unread burst, without the message text", async () => {
    const { employer, candidate, application } = await setup();
    await sendMessage(employer, { applicationId: application.id, body: "Secret salary figure 250000" }, at(0));
    await sendMessage(employer, { applicationId: application.id, body: "And another thing" }, at(1));
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email]);
    assert.match(testOutbox[0].subject, /New message from .* about Payroll Officer/);
    assert.doesNotMatch(testOutbox[0].text, /250000/);

    await markThreadRead(candidate, application.id, at(2));
    await sendMessage(employer, { applicationId: application.id, body: "After you read" }, at(3));
    await sendMessage(candidate, { applicationId: application.id, body: "Got it" }, at(4));
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email, candidate.email, employer.email]);
  });

  test("a withdrawn application closes the conversation but keeps its history", async () => {
    const { employer, candidate, application } = await setup();
    await sendMessage(employer, { applicationId: application.id, body: "Hello" });
    await withdrawApplication(candidate, { applicationId: application.id });
    await rejectsWith(sendMessage(employer, { applicationId: application.id, body: "Wait" }), /withdrawn/);
    await rejectsWith(sendMessage(candidate, { applicationId: application.id, body: "Sorry" }), /withdrawn/);
    const thread = await getThread(employer, application.id);
    assert.equal(thread!.messages.length, 1);
    assert.match(thread!.blockedReason!, /withdrawn/);
  });

  test("messages stop when the other account is suspended, and go with a deleted account", async () => {
    const { employer, candidate, application } = await setup();
    await sendMessage(employer, { applicationId: application.id, body: "Hello" });
    await prisma.user.update({ where: { id: employer.id }, data: { status: "SUSPENDED" } });
    await rejectsWith(sendMessage(candidate, { applicationId: application.id, body: "Hi" }), /no longer active/);

    const exported = JSON.stringify(await exportAccountData(employer));
    assert.match(exported, /"body":"Hello"/);
    assert.doesNotMatch(JSON.stringify(await exportAccountData(candidate)), /"body":"Hello"/);
    await prisma.user.delete({ where: { id: candidate.id } });
    assert.equal(await prisma.applicationMessage.count(), 0);
    assert.equal(await prisma.messageThreadRead.count(), 0);
  });
});

describe("Pakistan-time date fields", () => {
  test("are read as UTC+5 and reject impossible dates", () => {
    assert.equal(parsePktDateTime("2026-12-24T15:30")!.toISOString(), "2026-12-24T10:30:00.000Z");
    assert.equal(parsePktDateTime("2026-01-01T02:00")!.toISOString(), "2025-12-31T21:00:00.000Z");
    assert.equal(toPktDateTimeInput(new Date("2026-12-24T10:30:00Z")), "2026-12-24T15:30");
    for (const bad of ["", "tomorrow", "2026-02-31T10:00", "2026-12-24T25:00", "2026-12-24 15:30", "2026-12-24T15:30:00Z"]) {
      assert.equal(parsePktDateTime(bad), null, bad);
    }
  });
});

describe("interview scheduling", () => {
  const proposal = (applicationId: string, overrides: Record<string, unknown> = {}) => ({
    applicationId,
    slots: [slot(3), slot(4), ""],
    mode: "VIDEO",
    durationMinutes: 30 as number | null,
    location: "https://meet.example.com/abc",
    note: "You will meet the finance lead.",
    ...overrides,
  });

  test("the employer proposes times and the candidate accepts one", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await proposeInterview(employer, proposal(application.id));
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email]);
    assert.match(testOutbox[0].subject, /Interview invitation/);
    assert.match(testOutbox[0].text, /Proposed times:/);

    let [interview] = await listInterviews(application.id);
    assert.deepEqual([interview.status, interview.awaiting, interview.slots.length], ["PROPOSED", "CANDIDATE", 2]);
    // It is the candidate's turn, not the employer's.
    await rejectsWith(acceptInterviewSlot(employer, { interviewId: id, slotId: interview.slots[0].id }), /waiting for the other side/);
    await rejectsWith(acceptInterviewSlot(candidate, { interviewId: id, slotId: "not-a-slot" }), /one of the proposed times/);

    testOutbox.length = 0;
    await acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[1].id });
    [interview] = await listInterviews(application.id);
    assert.equal(interview.status, "CONFIRMED");
    assert.equal(interview.scheduledAt!.getTime(), interview.slots[1].startsAt.getTime());
    assert.deepEqual(testOutbox.map((item) => item.to).sort(), [candidate.email, employer.email].sort());
    assert.match(testOutbox[0].text, /calendar\.google\.com/);
    assert.match(testOutbox[0].text, new RegExp(`/interviews/${id}/calendar`));
    await rejectsWith(acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[0].id }), /no longer waiting/);
  });

  test("the candidate can suggest other times and the employer accepts", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await proposeInterview(employer, proposal(application.id));
    testOutbox.length = 0;
    await rejectsWith(proposeOtherTimes(employer, { interviewId: id, slots: [slot(6)] }), /waiting for the other side/);
    await proposeOtherTimes(candidate, { interviewId: id, slots: [slot(6), slot(7)] });
    let [interview] = await listInterviews(application.id);
    assert.deepEqual([interview.status, interview.awaiting], ["PROPOSED", "EMPLOYER"]);
    assert.deepEqual(interview.slots.map((item) => item.proposedBy), ["CANDIDATE", "CANDIDATE"]);
    assert.deepEqual(testOutbox.map((item) => item.to), [employer.email]);
    assert.match(testOutbox[0].subject, /New interview times suggested/);

    // Now the candidate must wait; the employer can accept or answer again.
    await rejectsWith(acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[0].id }), /waiting for the other side/);
    await proposeOtherTimes(employer, { interviewId: id, slots: [slot(8)] });
    [interview] = await listInterviews(application.id);
    assert.deepEqual([interview.awaiting, interview.slots.length, interview.slots[0].proposedBy], ["CANDIDATE", 1, "EMPLOYER"]);
    await acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[0].id });
    assert.equal((await listInterviews(application.id))[0].status, "CONFIRMED");
  });

  test("proposals are validated", async () => {
    const { employer, candidate, application } = await setup();
    const bad: [Record<string, unknown>, RegExp][] = [
      [{ slots: ["", ""] }, /at least one date/],
      [{ slots: [slot(-1)] }, /in the future/],
      [{ slots: [slot(120)] }, /within the next 90 days/],
      [{ slots: ["2026-02-31T10:00"] }, /not a valid date/],
      [{ slots: [slot(1), slot(2), slot(3), slot(4), slot(5), slot(6)] }, /up to 5 times/],
      [{ mode: "HOLOGRAM" }, /how the interview will take place/],
      [{ durationMinutes: 7 }, /how long/],
      [{ durationMinutes: null }, /how long/],
      [{ mode: "IN_PERSON", location: "" }, /address for an in-person/],
      [{ location: "x".repeat(301) }, /300 characters/],
      [{ note: "x".repeat(1001) }, /1,000 characters/],
    ];
    for (const [overrides, pattern] of bad) await rejectsWith(proposeInterview(employer, proposal(application.id, overrides)), pattern);
    await rejectsWith(proposeInterview(candidate, proposal(application.id)), /Only employers/);
    await rejectsWith(proposeInterview(await createUser("EMPLOYER"), proposal(application.id)), /Application not found/);
    assert.equal(await prisma.interview.count(), 0);

    // Duplicate times collapse, and only one interview can be in progress.
    const same = slot(2);
    await proposeInterview(employer, proposal(application.id, { slots: [same, same] }));
    assert.equal(await prisma.interviewSlot.count(), 1);
    await rejectsWith(proposeInterview(employer, proposal(application.id)), /already has an interview in progress/);
  });

  test("either side can cancel, and the other is told", async () => {
    const { employer, candidate, application } = await setup();
    const first = await proposeInterview(employer, proposal(application.id));
    testOutbox.length = 0;
    await cancelInterview(candidate, { interviewId: first.id, reason: "I accepted another offer." });
    let [interview] = await listInterviews(application.id);
    assert.deepEqual([interview.status, interview.cancelledBy, interview.cancelReason], ["CANCELLED", "CANDIDATE", "I accepted another offer."]);
    assert.deepEqual(testOutbox.map((item) => item.to), [employer.email]);
    assert.match(testOutbox[0].text, /I accepted another offer\./);
    await rejectsWith(cancelInterview(employer, { interviewId: first.id, reason: "" }), /already finished or cancelled/);

    // After a cancellation the employer can start again, then cancel a confirmed one.
    const second = await proposeInterview(employer, proposal(application.id));
    [interview] = await listInterviews(application.id);
    await acceptInterviewSlot(candidate, { interviewId: second.id, slotId: interview.slots[0].id });
    testOutbox.length = 0;
    await cancelInterview(employer, { interviewId: second.id, reason: "" });
    assert.deepEqual(testOutbox.map((item) => item.to), [candidate.email]);
    assert.equal((await listInterviews(application.id))[0].cancelledBy, "EMPLOYER");
  });

  test("outsiders cannot see or change an interview", async () => {
    const { employer, application } = await setup();
    const { id } = await proposeInterview(employer, proposal(application.id));
    const [interview] = await listInterviews(application.id);
    for (const outsider of [await createUser("EMPLOYER"), await createUser("CANDIDATE"), await createUser("ADMIN")]) {
      await rejectsWith(acceptInterviewSlot(outsider, { interviewId: id, slotId: interview.slots[0].id }), /Interview not found/);
      await rejectsWith(proposeOtherTimes(outsider, { interviewId: id, slots: [slot(5)] }), /Interview not found/);
      await rejectsWith(cancelInterview(outsider, { interviewId: id, reason: "" }), /Interview not found/);
      await rejectsWith(completeInterview(outsider, { interviewId: id }), /Interview not found/);
      assert.equal(await getInterviewForCalendar(outsider, id), null);
    }
    await rejectsWith(cancelInterview(null, { interviewId: id, reason: "" }), /log in/);
    assert.equal((await listInterviews(application.id))[0].status, "PROPOSED");
  });

  test("only the employer can complete an interview, and only after its time", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await proposeInterview(employer, proposal(application.id));
    const [interview] = await listInterviews(application.id);
    await rejectsWith(completeInterview(employer, { interviewId: id }), /once it is confirmed/);
    await acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[0].id });
    await rejectsWith(completeInterview(employer, { interviewId: id }), /its time has passed/);
    const afterwards = addDays(new Date(), 10);
    await rejectsWith(completeInterview(candidate, { interviewId: id }, afterwards), /Only the employer/);
    await completeInterview(employer, { interviewId: id }, afterwards);
    assert.equal((await listInterviews(application.id))[0].status, "COMPLETED");
    await rejectsWith(cancelInterview(employer, { interviewId: id, reason: "" }), /already finished/);
  });

  test("closing the application cancels its open interview", async () => {
    const first = await setup();
    await proposeInterview(first.employer, proposal(first.application.id));
    await withdrawApplication(first.candidate, { applicationId: first.application.id });
    let [interview] = await listInterviews(first.application.id);
    assert.deepEqual([interview.status, interview.cancelledBy], ["CANCELLED", "CANDIDATE"]);
    await rejectsWith(proposeInterview(first.employer, proposal(first.application.id)), /still open/);

    const second = await setup();
    await proposeInterview(second.employer, proposal(second.application.id));
    await updateApplicationStatusForEmployer(second.employer, { applicationId: second.application.id, status: "REJECTED" });
    [interview] = await listInterviews(second.application.id);
    assert.deepEqual([interview.status, interview.cancelledBy], ["CANCELLED", "EMPLOYER"]);
  });

  test("a confirmed interview has a calendar file and a Google Calendar link for its participants", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await proposeInterview(employer, proposal(application.id, { location: "Office 4; Gulberg, Lahore" }));
    assert.equal(await getInterviewForCalendar(candidate, id), null);
    const [interview] = await listInterviews(application.id);
    await acceptInterviewSlot(candidate, { interviewId: id, slotId: interview.slots[0].id });

    const event = await getInterviewForCalendar(candidate, id);
    assert.ok(event);
    assert.equal(event.end.getTime() - event.start.getTime(), 30 * 60_000);
    assert.ok(await getInterviewForCalendar(employer, id));

    const file = buildCalendarFile(event, new Date("2026-12-11T00:00:00Z"));
    const lines = file.split(String.fromCharCode(13, 10));
    assert.equal(lines[0], "BEGIN:VCALENDAR");
    assert.ok(lines.includes(`UID:interview-${id}@connect-hr`));
    assert.ok(lines.includes("DTSTAMP:20261211T000000Z"));
    assert.ok(lines.some((line) => /^DTSTART:[0-9]{8}T[0-9]{6}Z$/.test(line)));
    // Commas and semicolons are escaped so they cannot break the field.
    assert.ok(lines.includes(`LOCATION:Office 4${String.fromCharCode(92)}; Gulberg${String.fromCharCode(92)}, Lahore`));
    assert.match(lines.find((line) => line.startsWith("SUMMARY:"))!, /Interview: Payroll Officer/);

    const url = new URL(googleCalendarUrl(event));
    assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
    assert.equal(url.searchParams.get("location"), "Office 4; Gulberg, Lahore");
    assert.match(url.searchParams.get("dates")!, /^[0-9]{8}T[0-9]{6}Z\/[0-9]{8}T[0-9]{6}Z$/);
  });
});
