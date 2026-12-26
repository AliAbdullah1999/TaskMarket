import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { getNavBadges } from "../lib/nav-badges";
import { saveCandidateCv } from "../lib/services/cv";
import {
  MAX_PHOTOS, deleteCandidateDocument, getOwnDocumentFile, getPortfolioFileForEmployer, listCandidateDocuments, listPortfolioForEmployer, moveCandidateDocument,
  saveCandidateDocument, updateCandidateDocument,
} from "../lib/services/documents";
import { privateFileResponse } from "../lib/services/files";
import { runDailyMaintenance } from "../lib/services/maintenance";
import {
  addAbuseReportNote, assignAbuseReport, listAbuseReports, listMyAbuseReports, listReportableEmployers, resolveAbuseReport, submitAbuseReport,
} from "../lib/services/moderation";
import { saveCandidateProfile } from "../lib/services/profiles";
import { getUnlockedCvFile } from "../lib/services/unlocks";
import { activateMembership, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(resetDb);
after(() => prisma.$disconnect());

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const PDF = new TextEncoder().encode("%PDF-1.4 a certificate");
const HTML = new TextEncoder().encode("<html><script>alert(1)</script></html>");

async function worker(name = "Worker", workType: "DAILY_WAGE" | "SALARIED" = "DAILY_WAGE") {
  const user = await createUser("CANDIDATE", { fullName: name });
  await saveCandidateProfile(user, { headline: "Mason", summary: "", skills: "brickwork", experienceYears: 5, isPublic: true, workType });
  return { user, profile: await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } }) };
}

async function employerWith(plan: "EMPLOYER_BASIC" | "EMPLOYER_GROWTH" | null = "EMPLOYER_GROWTH") {
  const employer = await createUser("EMPLOYER");
  if (plan) await activateMembership(employer.id, plan);
  return employer;
}

const unlock = (employerId: string, candidateId: string, status: "UNLOCKED" | "PENDING" = "UNLOCKED") =>
  prisma.contactUnlock.create({ data: { employerId, candidateId, hireType: "DAILY_WAGE", amount: 100, status, unlockedAt: status === "UNLOCKED" ? new Date() : null } });

describe("worker portfolio", () => {
  test("accepts photographs and PDFs by content, with safe names, and refuses anything else", async () => {
    const { user } = await worker();
    const photo = await saveCandidateDocument(user, { label: "Boundary wall", fileName: "../../wall.php.JPG", bytes: JPEG, category: "WORK_PHOTO", description: "Finished in March", trade: "Mason" });
    await saveCandidateDocument(user, { label: "Trade certificate", fileName: "cert.pdf", bytes: PDF, category: "CERTIFICATE" });
    // A file whose name says "jpg" but whose content is something else is refused.
    await rejectsWith(saveCandidateDocument(user, { label: "Script", fileName: "photo.jpg", bytes: HTML }), /must be PDF files/);
    await rejectsWith(saveCandidateDocument(user, { label: "Big", fileName: "big.jpg", bytes: new Uint8Array(2 * 1024 * 1024 + 1) }), /2 MB or smaller/);
    await rejectsWith(saveCandidateDocument(user, { label: "Photo", fileName: "a.jpg", bytes: JPEG, category: "SELFIE" }), /what kind of item/);
    await rejectsWith(saveCandidateDocument(user, { label: "Photo", fileName: "a.jpg", bytes: JPEG, visibility: "EVERYONE" }), /who can see/);

    const items = await listCandidateDocuments(user.id);
    assert.deepEqual(items.map((item) => [item.label, item.mimeType, item.visibility, item.category]), [["Boundary wall", "image/jpeg", "PRIVATE", "WORK_PHOTO"], ["Trade certificate", "application/pdf", "PRIVATE", "CERTIFICATE"]]);
    assert.ok(!/[\\/]|php\.|\.\./.test(items[0].fileName) || items[0].fileName.endsWith(".jpg"));
    assert.ok(items[0].fileName.endsWith(".jpg") && !items[0].fileName.includes("/"));
    assert.ok(!("data" in items[0]));

    // The stored type, not the uploaded name, decides how the file is served; PDFs are never shown inline.
    const file = await getOwnDocumentFile(user, photo.id);
    const response = privateFileResponse(file!, { inline: true });
    assert.equal(response.headers.get("Content-Type"), "image/jpeg");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    const pdf = privateFileResponse({ fileName: "c.pdf", mimeType: "application/pdf", data: PDF }, { inline: true });
    assert.match(pdf.headers.get("Content-Disposition") ?? "", /^attachment/);
    assert.equal(privateFileResponse({ fileName: "x.html", mimeType: "text/html", data: HTML }, { inline: true }).headers.get("Content-Type"), "application/octet-stream");
  });

  test("only photographs of work can be public; certificates and PDFs cannot", async () => {
    const { user } = await worker();
    await rejectsWith(saveCandidateDocument(user, { label: "Certificate", fileName: "c.pdf", bytes: PDF, category: "WORK_SAMPLE", visibility: "PUBLIC" }), /Only photographs of your work/);
    await rejectsWith(saveCandidateDocument(user, { label: "Certificate", fileName: "c.jpg", bytes: JPEG, category: "CERTIFICATE", visibility: "PUBLIC" }), /Only photographs of your work/);
    const photo = await saveCandidateDocument(user, { label: "Tiled floor", fileName: "f.png", bytes: PNG, category: "PROJECT_PHOTO", visibility: "PUBLIC" });
    await rejectsWith(updateCandidateDocument(user, { documentId: photo.id, label: "Tiled floor", category: "CERTIFICATE", visibility: "PUBLIC" }), /Only photographs of your work/);
    await updateCandidateDocument(user, { documentId: photo.id, label: "Tiled floor, Gulberg", category: "PROJECT_PHOTO", visibility: "UNLOCKED", description: "Marble" });
    const [stored] = await listCandidateDocuments(user.id);
    assert.deepEqual([stored.label, stored.visibility, stored.description], ["Tiled floor, Gulberg", "UNLOCKED", "Marble"]);
  });

  test("photographs and documents have separate limits", async () => {
    const { user } = await worker();
    for (let index = 0; index < MAX_PHOTOS; index += 1) await saveCandidateDocument(user, { label: `Photo ${index}`, fileName: "p.jpg", bytes: JPEG, category: "WORK_PHOTO" });
    await rejectsWith(saveCandidateDocument(user, { label: "One more", fileName: "p.jpg", bytes: JPEG }), /up to 10 photographs/);
    await saveCandidateDocument(user, { label: "A document", fileName: "d.pdf", bytes: PDF });
    assert.equal((await listCandidateDocuments(user.id)).length, MAX_PHOTOS + 1);
  });

  test("an employer opens exactly what the worker allowed: public with a plan, shared only after an unlock, private never", async () => {
    const { user, profile } = await worker();
    const other = await worker("Other worker");
    const publicPhoto = await saveCandidateDocument(user, { label: "Public photo", fileName: "a.jpg", bytes: JPEG, category: "WORK_PHOTO", visibility: "PUBLIC" });
    const shared = await saveCandidateDocument(user, { label: "Shared certificate", fileName: "b.pdf", bytes: PDF, category: "CERTIFICATE", visibility: "UNLOCKED" });
    const secret = await saveCandidateDocument(user, { label: "Private note", fileName: "c.pdf", bytes: PDF });
    const browsing = await employerWith();
    const paid = await employerWith();
    const pendingPayer = await employerWith();
    const noPlan = await employerWith(null);
    await unlock(paid.id, user.id);
    await unlock(pendingPayer.id, user.id, "PENDING");
    const labels = async (actor: Parameters<typeof listPortfolioForEmployer>[0]) => (await listPortfolioForEmployer(actor, profile.id)).map((item) => item.label);
    const opens = async (actor: Parameters<typeof listPortfolioForEmployer>[0], id: string, at = profile.id) => Boolean(await getPortfolioFileForEmployer(actor, at, id));

    assert.deepEqual(await labels(browsing), ["Public photo"]);
    assert.deepEqual(await labels(pendingPayer), ["Public photo"]);
    assert.deepEqual(await labels(paid), ["Public photo", "Shared certificate"]);
    for (const actor of [noPlan, user, other.user, null]) assert.deepEqual(await labels(actor), []);

    assert.deepEqual([await opens(browsing, publicPhoto.id), await opens(browsing, shared.id), await opens(browsing, secret.id)], [true, false, false]);
    assert.deepEqual([await opens(pendingPayer, shared.id), await opens(paid, shared.id), await opens(paid, secret.id)], [false, true, false]);
    for (const actor of [noPlan, other.user, null]) assert.equal(await opens(actor, publicPhoto.id), false);
    // A document id cannot be reached through another worker's profile.
    assert.equal(await opens(paid, shared.id, other.profile.id), false);
    assert.equal(await opens(browsing, publicPhoto.id, other.profile.id), false);
    const listed = JSON.stringify(await listPortfolioForEmployer(paid, profile.id));
    assert.ok(!listed.includes("fileName") && !listed.includes("data") && !listed.includes(user.id));

    // Hiding the profile closes the public items to employers who have not unlocked the worker.
    await prisma.candidateProfile.update({ where: { id: profile.id }, data: { isPublic: false } });
    assert.equal(await opens(browsing, publicPhoto.id), false);
    assert.equal(await opens(paid, shared.id), true);
    // Making an item private takes effect at once, for everyone.
    await updateCandidateDocument(user, { documentId: shared.id, label: "Shared certificate", category: "CERTIFICATE", visibility: "PRIVATE" });
    assert.equal(await opens(paid, shared.id), false);
  });

  test("a plan without the worker's category opens nothing", async () => {
    const salaried = await worker("Salaried", "SALARIED");
    const photo = await saveCandidateDocument(salaried.user, { label: "Office", fileName: "a.jpg", bytes: JPEG, category: "WORK_PHOTO", visibility: "PUBLIC" });
    const basic = await employerWith("EMPLOYER_BASIC");
    assert.deepEqual(await listPortfolioForEmployer(basic, salaried.profile.id), []);
    assert.equal(await getPortfolioFileForEmployer(basic, salaried.profile.id, photo.id), null);
  });

  test("only the owner can change, reorder or remove an item, and the CV keeps its own rules", async () => {
    const { user, profile } = await worker();
    const intruder = await worker("Intruder");
    const employer = await employerWith();
    const first = await saveCandidateDocument(user, { label: "First", fileName: "a.jpg", bytes: JPEG, category: "WORK_PHOTO", visibility: "PUBLIC" });
    const second = await saveCandidateDocument(user, { label: "Second", fileName: "b.jpg", bytes: JPEG, category: "WORK_PHOTO", visibility: "PUBLIC" });
    const third = await saveCandidateDocument(user, { label: "Third", fileName: "c.jpg", bytes: JPEG, category: "WORK_PHOTO", visibility: "PUBLIC" });
    for (const actor of [intruder.user, employer]) {
      await rejectsWith(updateCandidateDocument(actor, { documentId: first.id, label: "Hacked", visibility: "PUBLIC", category: "WORK_PHOTO" }), /not found|Only candidate/);
      await rejectsWith(moveCandidateDocument(actor, { documentId: first.id, direction: "down" }), /not found|Only candidate/);
      await rejectsWith(deleteCandidateDocument(actor, { documentId: first.id }), /not found|Only candidate/);
      assert.equal(await getOwnDocumentFile(actor, first.id), null);
    }
    await moveCandidateDocument(user, { documentId: third.id, direction: "up" });
    await moveCandidateDocument(user, { documentId: first.id, direction: "up" });
    assert.deepEqual((await listCandidateDocuments(user.id)).map((item) => item.label), ["First", "Third", "Second"]);
    assert.deepEqual((await listPortfolioForEmployer(employer, profile.id)).map((item) => item.label), ["First", "Third", "Second"]);
    await deleteCandidateDocument(user, { documentId: second.id });
    assert.equal(await getPortfolioFileForEmployer(employer, profile.id, second.id), null);

    // The CV is untouched by any of this: it still opens only after an unlock.
    await saveCandidateCv(user, { fileName: "cv.pdf", bytes: PDF });
    assert.equal(await getUnlockedCvFile(employer, profile.id), null);
    assert.equal((await listPortfolioForEmployer(employer, profile.id)).some((item) => /cv/i.test(item.label)), false);
    await unlock(employer.id, user.id);
    assert.ok(await getUnlockedCvFile(employer, profile.id));
  });
});

describe("reports about accounts", () => {
  const story = "He called at midnight several times and was abusive when I said no.";

  test("a worker can report only an employer who holds their contact details", async () => {
    const { user } = await worker();
    const caller = await employerWith();
    const stranger = await employerWith();
    const pending = await employerWith();
    const mine = await unlock(caller.id, user.id);
    const notYet = await unlock(pending.id, user.id, "PENDING");
    const otherWorker = await worker("Other");
    const theirs = await unlock(stranger.id, otherWorker.user.id);

    assert.deepEqual((await listReportableEmployers(user)).map((row) => row.unlockId), [mine.id]);
    assert.deepEqual(await listReportableEmployers(caller), []);
    await rejectsWith(submitAbuseReport(null, { category: "HARASSMENT", details: story, unlockId: mine.id }), /log in/);
    await rejectsWith(submitAbuseReport(user, { category: "HARASSMENT", details: "too short", unlockId: mine.id }), /Describe what happened/);
    await rejectsWith(submitAbuseReport(user, { category: "FAKE_PROFILE", details: story, unlockId: mine.id }), /what the report is about/);
    await rejectsWith(submitAbuseReport(user, { category: "HARASSMENT", details: story, unlockId: theirs.id }), /Choose the employer/);
    await rejectsWith(submitAbuseReport(user, { category: "HARASSMENT", details: story, unlockId: notYet.id }), /Choose the employer/);
    await rejectsWith(submitAbuseReport(user, { category: "HARASSMENT", details: story }), /Choose the employer/);
    const report = await submitAbuseReport(user, { category: "HARASSMENT", details: story, unlockId: mine.id });
    await rejectsWith(submitAbuseReport(user, { category: "PRIVACY_VIOLATION", details: story, unlockId: mine.id }), /already have a report/);
    const stored = await prisma.abuseReport.findUniqueOrThrow({ where: { id: report.id } });
    assert.deepEqual([stored.reporterId, stored.subjectId, stored.status], [user.id, caller.id, "OPEN"]);
  });

  test("an employer can report a worker they can see; wrong contact details only after an unlock", async () => {
    const visible = await worker("Visible");
    const salaried = await worker("Salaried", "SALARIED");
    const hidden = await worker("Hidden");
    await prisma.candidateProfile.update({ where: { id: hidden.profile.id }, data: { isPublic: false } });
    const basic = await employerWith("EMPLOYER_BASIC");
    const noPlan = await employerWith(null);
    const details = "The certificates listed on this profile belong to another person.";
    await rejectsWith(submitAbuseReport(noPlan, { category: "FAKE_PROFILE", details, profileId: visible.profile.id }), /Worker not found/);
    await rejectsWith(submitAbuseReport(basic, { category: "FAKE_PROFILE", details, profileId: salaried.profile.id }), /Worker not found/);
    await rejectsWith(submitAbuseReport(basic, { category: "FAKE_PROFILE", details, profileId: hidden.profile.id }), /Worker not found/);
    await rejectsWith(submitAbuseReport(basic, { category: "HARASSMENT", details, profileId: visible.profile.id }), /what the report is about/);
    await rejectsWith(submitAbuseReport(basic, { category: "INCORRECT_CONTACT", details, profileId: visible.profile.id }), /only for a worker you have unlocked/);
    await submitAbuseReport(basic, { category: "MISLEADING_CREDENTIALS", details, profileId: visible.profile.id });
    await unlock(basic.id, hidden.user.id);
    await submitAbuseReport(basic, { category: "INCORRECT_CONTACT", details: "The phone number is switched off and the email bounces.", profileId: hidden.profile.id });

    // The employer's own list names the worker by trade, never by name or contact details.
    const mine = JSON.stringify(await listMyAbuseReports(basic));
    for (const secret of ["Visible", "Hidden", visible.user.email, hidden.user.email, "03001234567"]) assert.ok(!mine.includes(secret), `leaked ${secret}`);
  });

  test("reports never change an account by themselves; an administrator decides, with a reason, and it is audited", async () => {
    const { user } = await worker();
    const employer = await employerWith();
    const admin = await createUser("ADMIN");
    // Five different workers report the same employer: still nothing happens automatically.
    const reports = [(await submitAbuseReport(user, { category: "HARASSMENT", details: story, unlockId: (await unlock(employer.id, user.id)).id })).id];
    for (let index = 0; index < 4; index += 1) {
      const another = await worker(`Another ${index}`);
      reports.push((await submitAbuseReport(another.user, { category: "FAKE_EMPLOYER", details: story, unlockId: (await unlock(employer.id, another.user.id)).id })).id);
    }
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: employer.id } })).status, "ACTIVE");
    await runDailyMaintenance();
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: employer.id } })).status, "ACTIVE");
    assert.deepEqual(await getNavBadges(admin), { "/admin/account-reports": 5 });

    for (const actor of [user, employer, null]) {
      await rejectsWith(listAbuseReports(actor), /Admin access required/);
      await rejectsWith(assignAbuseReport(actor, reports[0]), /Admin access required/);
      await rejectsWith(addAbuseReportNote(actor, { reportId: reports[0], body: "note" }), /Admin access required/);
      await rejectsWith(resolveAbuseReport(actor, { reportId: reports[0], decision: "action", note: "because", suspend: true }), /Admin access required/);
    }

    const queue = await listAbuseReports(admin);
    assert.equal(queue.total, 5);
    assert.match(queue.items[0].subjectSignals.join(" | "), /5 reports about this account/);
    assert.equal((await listAbuseReports(admin, { category: "HARASSMENT" })).total, 1);

    await assignAbuseReport(admin, reports[0]);
    await addAbuseReportNote(admin, { reportId: reports[0], body: "Called the worker; call log matches." });
    assert.equal((await listMyAbuseReports(user))[0].status, "IN_REVIEW");
    // Internal notes and the reporter's identity stay with administrators.
    assert.ok(!JSON.stringify(await listMyAbuseReports(user)).includes("call log matches"));
    assert.ok(!JSON.stringify(await listMyAbuseReports(employer)).includes(story));

    await rejectsWith(resolveAbuseReport(admin, { reportId: reports[0], decision: "action", note: "" }), /reason for the decision/);
    await rejectsWith(resolveAbuseReport(admin, { reportId: reports[1], decision: "dismiss", note: "No evidence found.", suspend: true }), /only when the report is upheld/);
    await rejectsWith(resolveAbuseReport(admin, { reportId: reports[1], decision: "ban", note: "No evidence found." }), /uphold or dismiss/);

    // Dismissed, and upheld without the box ticked: the account is untouched.
    await resolveAbuseReport(admin, { reportId: reports[1], decision: "dismiss", note: "No evidence found." });
    await resolveAbuseReport(admin, { reportId: reports[2], decision: "action", note: "Warned the employer by phone." });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: employer.id } })).status, "ACTIVE");
    await rejectsWith(resolveAbuseReport(admin, { reportId: reports[1], decision: "action", note: "Changed my mind." }), /already been reviewed/);

    // Suspension is an explicit choice on an upheld report, and goes through the audited account action.
    const result = await resolveAbuseReport(admin, { reportId: reports[0], decision: "action", note: "Confirmed harassment by phone records.", suspend: true });
    assert.deepEqual(result, { decision: "action", suspended: true });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: employer.id } })).status, "SUSPENDED");
    const audit = (await prisma.adminAuditLog.findMany({ orderBy: { createdAt: "asc" } })).map((entry) => entry.action);
    assert.deepEqual(audit, ["ABUSE_REPORT_ASSIGNED", "ABUSE_REPORT_DISMISSED", "ABUSE_REPORT_UPHELD", "ABUSE_REPORT_UPHELD", "ACCOUNT_SUSPENDED"]);

    // The reporter is told it was reviewed, not what was decided about the other account.
    const notice = await prisma.notification.findFirstOrThrow({ where: { userId: user.id, kind: "REPORT" } });
    assert.match(notice.title, /has been reviewed/);
    assert.ok(!/suspend/i.test(notice.body));
    assert.equal(await prisma.notification.count({ where: { userId: employer.id } }), 0);
    assert.equal((await listAbuseReports(admin)).total, 2);
    assert.equal((await listAbuseReports(admin, { status: "all" })).total, 5);
  });

  test("a member who keeps filing reports is limited, and an unconfirmed email cannot report", async () => {
    const { user } = await worker();
    const unconfirmed = await createUser("CANDIDATE", { verified: false });
    const first = await employerWith();
    await rejectsWith(submitAbuseReport(unconfirmed, { category: "HARASSMENT", details: story, unlockId: (await unlock(first.id, unconfirmed.id)).id }), /email/i);
    let refused = 0;
    for (let index = 0; index < 7; index += 1) {
      const employer = await employerWith();
      const row = await unlock(employer.id, user.id);
      try {
        await submitAbuseReport(user, { category: "SUSPICIOUS_BEHAVIOR", details: story, unlockId: row.id });
      } catch {
        refused += 1;
      }
    }
    assert.equal(refused, 2);
    assert.equal(await prisma.abuseReport.count({ where: { reporterId: user.id } }), 5);
  });
});
