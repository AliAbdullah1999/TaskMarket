import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { getNavBadges } from "../lib/nav-badges";
import { withBadges } from "../lib/navigation";
import { submitApplication, withdrawApplication } from "../lib/services/applications";
import { acceptInterviewSlot, cancelInterview, listInterviews, proposeInterview, sendInterviewReminders } from "../lib/services/interviews";
import { runDailyMaintenance } from "../lib/services/maintenance";
import { getThread, markThreadRead, reportMessage, sendMessage } from "../lib/services/messages";
import { countOpenMessageReports, listOpenMessageReports, resolveMessageReport } from "../lib/services/moderation";
import { toPktDateTimeInput } from "../lib/time";
import { createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

async function setup() {
  const employer = await createUser("EMPLOYER");
  const candidate = await createUser("CANDIDATE");
  const admin = await createUser("ADMIN");
  const job = await createJob(employer.id, { title: "Payroll Officer (Lahore)" });
  const application = await submitApplication(candidate, { jobId: job.id, coverLetter: "" });
  testOutbox.length = 0;
  return { employer, candidate, admin, job, application };
}

const hoursFrom = (now: Date, hours: number) => new Date(now.getTime() + hours * 60 * 60 * 1000);

describe("reporting a message", () => {
  test("a participant can report the other side's message once, with a reason", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Pay a fee to proceed." });
    await rejectsWith(reportMessage(null, { messageId: id, reason: "Asks for money" }), /log in/);
    await rejectsWith(reportMessage(candidate, { messageId: id, reason: "bad" }), /what is wrong/);
    await rejectsWith(reportMessage(employer, { messageId: id, reason: "Reporting myself" }), /your own message/);
    await rejectsWith(reportMessage(candidate, { messageId: "missing", reason: "Asks for money" }), /not found/);
    await reportMessage(candidate, { messageId: id, reason: "  Asks for money  " });
    await rejectsWith(reportMessage(candidate, { messageId: id, reason: "Asks for money again" }), /already reported/);
    const report = await prisma.messageReport.findFirstOrThrow();
    assert.equal(report.reason, "Asks for money");
    assert.equal(report.status, "OPEN");
    // No email goes to the sender about the report.
    assert.equal(testOutbox.filter((email) => /report/i.test(email.subject)).length, 0);
  });

  test("people outside the conversation cannot report, and learn nothing", async () => {
    const { employer, admin, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Hello there" });
    const outsider = await createUser("CANDIDATE");
    const otherEmployer = await createUser("EMPLOYER");
    for (const actor of [outsider, otherEmployer, admin]) {
      await rejectsWith(reportMessage(actor, { messageId: id, reason: "Not my conversation" }), /Message not found/);
    }
    assert.equal(await prisma.messageReport.count(), 0);
  });

  test("only the reporter sees that a message was reported", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Hello there" });
    await reportMessage(candidate, { messageId: id, reason: "Rude message" });
    assert.equal((await getThread(candidate, application.id))!.messages[0].reported, true);
    assert.equal((await getThread(employer, application.id))!.messages[0].reported, false);
  });
});

describe("reviewing message reports", () => {
  test("only administrators can list or resolve reports", async () => {
    const { employer, candidate, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Hello there" });
    await reportMessage(candidate, { messageId: id, reason: "Rude message" });
    const report = await prisma.messageReport.findFirstOrThrow();
    for (const actor of [null, employer, candidate]) {
      assert.throws(() => listOpenMessageReports(actor), /Admin access required/);
      await rejectsWith(resolveMessageReport(actor, { reportId: report.id, decision: "remove" }), /Admin access required/);
    }
    assert.equal((await prisma.applicationMessage.findUniqueOrThrow({ where: { id } })).removedAt, null);
  });

  test("removing hides the text from both sides, closes the report and is audited", async () => {
    const { employer, candidate, admin, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Pay a fee to proceed." });
    await sendMessage(employer, { applicationId: application.id, body: "A normal message." });
    await reportMessage(candidate, { messageId: id, reason: "Asks for money" });
    const [listed] = await listOpenMessageReports(admin);
    assert.equal(listed.message.body, "Pay a fee to proceed.");
    assert.equal(listed.reason, "Asks for money");
    assert.equal(await countOpenMessageReports(), 1);

    await rejectsWith(resolveMessageReport(admin, { reportId: listed.id, decision: "delete-everything" }), /Choose whether/);
    await resolveMessageReport(admin, { reportId: listed.id, decision: "remove", note: "Fee request" });
    await rejectsWith(resolveMessageReport(admin, { reportId: listed.id, decision: "dismiss" }), /already been reviewed/);

    for (const viewer of [candidate, employer]) {
      const [first, second] = (await getThread(viewer, application.id))!.messages;
      assert.deepEqual([first.removed, first.body], [true, ""]);
      assert.deepEqual([second.removed, second.body], [false, "A normal message."]);
    }
    const report = await prisma.messageReport.findUniqueOrThrow({ where: { id: listed.id } });
    assert.deepEqual([report.status, report.resolvedById, report.resolutionNote], ["ACTIONED", admin.id, "Fee request"]);
    assert.equal(await countOpenMessageReports(), 0);
    const audit = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: "MESSAGE_REMOVED" } });
    assert.equal(audit.targetId, id);
    assert.ok(!JSON.stringify(audit.details).includes("Pay a fee"));
    await rejectsWith(reportMessage(candidate, { messageId: id, reason: "Report it again" }), /already been removed/);
  });

  test("dismissing leaves the message in place", async () => {
    const { employer, candidate, admin, application } = await setup();
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "Interview on Monday?" });
    await reportMessage(candidate, { messageId: id, reason: "Reported by mistake" });
    const report = await prisma.messageReport.findFirstOrThrow();
    await resolveMessageReport(admin, { reportId: report.id, decision: "dismiss" });
    assert.equal((await prisma.messageReport.findUniqueOrThrow({ where: { id: report.id } })).status, "DISMISSED");
    assert.equal((await getThread(candidate, application.id))!.messages[0].body, "Interview on Monday?");
    assert.equal((await prisma.adminAuditLog.count({ where: { action: "MESSAGE_REPORT_DISMISSED" } })), 1);
  });
});

describe("navigation badges", () => {
  test("show unread messages to the recipient and open reports to administrators", async () => {
    const { employer, candidate, admin, application } = await setup();
    assert.deepEqual(await getNavBadges(candidate), {});
    assert.deepEqual(await getNavBadges(null), {});
    const { id } = await sendMessage(employer, { applicationId: application.id, body: "One" });
    await sendMessage(employer, { applicationId: application.id, body: "Two" });
    assert.deepEqual(await getNavBadges(candidate), { "/applications": 2 });
    assert.deepEqual(await getNavBadges(employer), {});
    await markThreadRead(candidate, application.id);
    assert.deepEqual(await getNavBadges(candidate), {});

    assert.deepEqual(await getNavBadges(admin), {});
    await reportMessage(candidate, { messageId: id, reason: "Rude message" });
    assert.deepEqual(await getNavBadges(admin), { "/admin/reports": 1 });
  });

  test("badges attach to the matching navigation item only", () => {
    const items = [{ href: "/a", label: "A", icon: "x" }, { href: "/b", label: "B", icon: "x" }];
    assert.deepEqual(withBadges(items, { "/b": 3 }).map((item) => item.badge), [undefined, 3]);
  });
});

describe("interview reminders", () => {
  async function confirmed(hoursAhead: number, now: Date) {
    const context = await setup();
    const start = hoursFrom(now, hoursAhead);
    const { id: interviewId } = await proposeInterview(context.employer, {
      applicationId: context.application.id,
      slots: [toPktDateTimeInput(start)],
      mode: "VIDEO",
      durationMinutes: 30,
      location: "https://meet.example/abc",
      note: "",
    }, now);
    const [interview] = await listInterviews(context.application.id);
    await acceptInterviewSlot(context.candidate, { interviewId, slotId: interview.slots[0].id }, now);
    testOutbox.length = 0;
    return { ...context, interviewId };
  }

  test("both sides are reminded once, shortly before a confirmed interview", async () => {
    const now = new Date();
    const { employer, candidate, interviewId } = await confirmed(20, now);
    assert.equal(await sendInterviewReminders(now), 1);
    assert.deepEqual(testOutbox.map((email) => email.to).sort(), [candidate.email, employer.email].sort());
    assert.ok(testOutbox.every((email) => /^Reminder: interview for Payroll Officer/.test(email.subject) && email.text.includes("https://meet.example/abc")));
    assert.ok((await prisma.interview.findUniqueOrThrow({ where: { id: interviewId } })).reminderSentAt);
    assert.equal(await sendInterviewReminders(now), 0);
    assert.equal(testOutbox.length, 2);
  });

  test("interviews further ahead wait for a later run, which the daily job performs", async () => {
    const now = new Date();
    await confirmed(60, now);
    assert.equal(await sendInterviewReminders(now), 0);
    assert.equal(testOutbox.length, 0);
    const later = await runDailyMaintenance(hoursFrom(now, 30));
    assert.equal(later.interviewReminders, 1);
    assert.equal((await runDailyMaintenance(hoursFrom(now, 31))).interviewReminders, 0);
  });

  test("no reminder for cancelled or unconfirmed interviews, withdrawn applications or suspended accounts", async () => {
    const now = new Date();
    const cancelled = await confirmed(20, now);
    await cancelInterview(cancelled.candidate, { interviewId: cancelled.interviewId, reason: "" }, now);

    const withdrawn = await confirmed(20, now);
    await withdrawApplication(withdrawn.candidate, { applicationId: withdrawn.application.id });

    const suspended = await confirmed(20, now);
    await prisma.user.update({ where: { id: suspended.employer.id }, data: { status: "SUSPENDED" } });

    const proposedOnly = await setup();
    await proposeInterview(proposedOnly.employer, {
      applicationId: proposedOnly.application.id,
      slots: [toPktDateTimeInput(hoursFrom(now, 20))],
      mode: "PHONE",
      durationMinutes: 30,
      location: "",
      note: "",
    }, now);

    testOutbox.length = 0;
    assert.equal(await sendInterviewReminders(now), 0);
    assert.equal(testOutbox.length, 0);
  });
});
