import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { exportAccountData } from "../lib/services/accounts";
import { setAvailability } from "../lib/services/availability";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "../lib/services/inbox";
import { saveCandidateProfile } from "../lib/services/profiles";
import {
  createSavedSearch, deleteSavedSearch, getSavedSearchUnsubscribeState, listSavedSearches, notifyImmediateSearches, savedSearchUnsubscribeToken,
  sendSavedSearchDigests, unsubscribeSavedSearch, updateSavedSearch,
} from "../lib/services/saved-searches";
import {
  DEFAULT_FOLDERS, addWorkerNote, createFolder, deleteFolder, deleteWorkerNote, ensureDefaultFolders, getSavedState, listFolders, listSavedWorkers, listWorkerNotes,
  moveSavedWorker, removeSavedWorker, renameFolder, saveWorker, savedProfileIds,
} from "../lib/services/saved-workers";
import { addDays } from "../lib/time";
import { activateMembership, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

async function worker(name: string, options: { workType?: "DAILY_WAGE" | "SALARIED"; headline?: string; skills?: string; city?: string; isPublic?: boolean } = {}) {
  const user = await createUser("CANDIDATE", { fullName: name, city: options.city ?? "Karachi" });
  await saveCandidateProfile(user, { headline: options.headline ?? "Plumber", summary: "", skills: options.skills ?? "pipes", experienceYears: 3, isPublic: options.isPublic ?? true, workType: options.workType ?? "DAILY_WAGE" });
  return { user, profile: await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } }) };
}

async function employerWith(plan: "EMPLOYER_BASIC" | "EMPLOYER_GROWTH" | null = "EMPLOYER_GROWTH") {
  const employer = await createUser("EMPLOYER");
  if (plan) await activateMembership(employer.id, plan);
  return employer;
}

const unlock = (employerId: string, candidateId: string) => prisma.contactUnlock.create({ data: { employerId, candidateId, hireType: "DAILY_WAGE", amount: 100, status: "UNLOCKED", unlockedAt: new Date() } });
const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

describe("saved workers and folders", () => {
  test("saving needs a plan that covers the worker, and a worker is saved once", async () => {
    const daily = await worker("Daily");
    const salaried = await worker("Salaried", { workType: "SALARIED" });
    const hidden = await worker("Hidden", { isPublic: false });
    const noPlan = await employerWith(null);
    const basic = await employerWith("EMPLOYER_BASIC");
    await rejectsWith(saveWorker(null, { profileId: daily.profile.id }), /log in|Employer/i);
    await rejectsWith(saveWorker(daily.user, { profileId: daily.profile.id }), /Employer/i);
    await rejectsWith(saveWorker(noPlan, { profileId: daily.profile.id }), /active plan/);
    await rejectsWith(saveWorker(basic, { profileId: salaried.profile.id }), /no longer available/);
    await rejectsWith(saveWorker(basic, { profileId: hidden.profile.id }), /no longer available/);
    await rejectsWith(saveWorker(basic, { profileId: "does-not-exist" }), /no longer available/);
    await saveWorker(basic, { profileId: daily.profile.id });
    await rejectsWith(saveWorker(basic, { profileId: daily.profile.id }), /already in your saved workers/);
    assert.deepEqual([...(await savedProfileIds(basic, [daily.profile.id, salaried.profile.id]))], [daily.profile.id]);
    assert.equal(await prisma.savedCandidate.count(), 1);
  });

  test("folders belong to one employer: another employer cannot use, rename or delete them", async () => {
    const { profile } = await worker("Worker");
    const mine = await employerWith();
    const theirs = await employerWith();
    await ensureDefaultFolders(mine);
    await ensureDefaultFolders(mine);
    const { folders } = await listFolders(mine);
    assert.deepEqual(folders.map((folder) => folder.name), [...DEFAULT_FOLDERS]);
    assert.equal((await listFolders(theirs)).folders.length, 0);

    const custom = await createFolder(mine, { name: "  Site A   crew " });
    assert.equal(custom.name, "Site A crew");
    await rejectsWith(createFolder(mine, { name: "site a crew" }), /already have a folder/i);
    await rejectsWith(createFolder(mine, { name: "" }), /name of up to/);
    await rejectsWith(saveWorker(theirs, { profileId: profile.id, folderId: custom.id }), /Folder not found/);
    await rejectsWith(renameFolder(theirs, { folderId: custom.id, name: "Stolen" }), /Folder not found/);
    await rejectsWith(deleteFolder(theirs, custom.id), /Folder not found/);

    await saveWorker(mine, { profileId: profile.id, folderId: custom.id });
    await saveWorker(theirs, { profileId: profile.id });
    assert.equal((await getSavedState(mine, profile.id))?.folderId, custom.id);
    await rejectsWith(moveSavedWorker(theirs, { profileId: profile.id, folderId: folders[0].id }), /Folder not found/);
    await moveSavedWorker(mine, { profileId: profile.id, folderId: folders[0].id });
    assert.equal((await listSavedWorkers(mine, { folderId: folders[0].id })).total, 1);
    assert.equal((await listSavedWorkers(mine, { folderId: custom.id })).total, 0);

    // Deleting a folder keeps the worker saved.
    await deleteFolder(mine, folders[0].id);
    assert.equal((await getSavedState(mine, profile.id))?.folderId, null);
    assert.equal((await listSavedWorkers(mine, { folderId: "none" })).total, 1);
    await removeSavedWorker(mine, profile.id);
    await rejectsWith(removeSavedWorker(mine, profile.id), /not in your saved workers/);
    assert.ok(await getSavedState(theirs, profile.id));
  });

  test("the saved list shows no profile once the worker hides it, and the name only after an unlock", async () => {
    const shown = await worker("Shown Name");
    const gone = await worker("Gone Name");
    const paid = await worker("Paid Name");
    const employer = await employerWith();
    for (const item of [shown, gone, paid]) await saveWorker(employer, { profileId: item.profile.id });
    await unlock(employer.id, paid.user.id);
    await prisma.candidateProfile.update({ where: { id: gone.profile.id }, data: { isPublic: false } });
    await prisma.candidateProfile.update({ where: { id: paid.profile.id }, data: { isPublic: false } });

    const { items } = await listSavedWorkers(employer);
    const byProfile = new Map(items.map((item) => [item.profileId, item]));
    assert.ok(byProfile.get(shown.profile.id)?.profile);
    assert.equal(byProfile.get(shown.profile.id)?.unlockedName, null);
    assert.equal(byProfile.get(gone.profile.id)?.profile, null);
    assert.equal(byProfile.get(paid.profile.id)?.unlockedName, "Paid Name");
    assert.ok(byProfile.get(paid.profile.id)?.profile);
    const text = JSON.stringify(items);
    for (const secret of ["Shown Name", "Gone Name", shown.user.email, paid.user.email, "03001234567"]) assert.ok(!text.includes(secret), `leaked ${secret}`);
    for (const item of items) if (item.profile) assert.deepEqual(Object.keys(item.profile.user), ["city"]);

    // When the plan lapses nothing but unlocked workers keep their profile in the list.
    await prisma.subscription.updateMany({ where: { userId: employer.id }, data: { currentPeriodEnd: addDays(new Date(), -1) } });
    const lapsed = await listSavedWorkers(employer);
    assert.deepEqual(lapsed.items.filter((item) => item.profile).map((item) => item.profileId), [paid.profile.id]);
  });
});

describe("private employer notes", () => {
  test("notes need a saved or unlocked worker and are visible to their author alone", async () => {
    const { user, profile } = await worker("Worker");
    const author = await employerWith();
    const other = await employerWith();
    await rejectsWith(addWorkerNote(author, { profileId: profile.id, body: "Called on Monday" }), /Save or unlock this worker before adding a note/);
    await saveWorker(author, { profileId: profile.id });
    await rejectsWith(addWorkerNote(author, { profileId: profile.id, body: " " }), /note/i);
    await rejectsWith(addWorkerNote(user, { profileId: profile.id, body: "I am the worker" }), /Employer/i);
    const note = await addWorkerNote(author, { profileId: profile.id, body: "Called on Monday, asked for 2,500 a day" });
    await pause();
    await addWorkerNote(author, { profileId: profile.id, body: "Second call: agreed" });

    const mine = await listWorkerNotes(author, profile.id);
    assert.deepEqual(mine.map((item) => item.body), ["Second call: agreed", "Called on Monday, asked for 2,500 a day"]);
    assert.ok(mine.every((item) => item.createdAt instanceof Date));
    assert.deepEqual(await listWorkerNotes(other, profile.id), []);
    assert.deepEqual(await listWorkerNotes(user, profile.id), []);
    await rejectsWith(deleteWorkerNote(other, note.id), /not found/i);
    await rejectsWith(deleteWorkerNote(user, note.id), /Employer|not found/i);

    // The worker's own data export never contains what employers wrote or saved about them.
    const workerExport = JSON.stringify(await exportAccountData(user));
    assert.ok(!workerExport.includes("Called on Monday") && !workerExport.includes("Second call"));
    assert.deepEqual((await exportAccountData(user)).account.employerNotes, []);
    assert.deepEqual((await exportAccountData(user)).account.savedCandidates, []);
    assert.match(JSON.stringify(await exportAccountData(author)), /Called on Monday/);
    assert.equal((await listSavedWorkers(author, { q: "agreed" })).total, 1);
    assert.equal((await listSavedWorkers(author, { q: "nothing like this" })).total, 0);

    await deleteWorkerNote(author, note.id);
    assert.equal((await listWorkerNotes(author, profile.id)).length, 1);
  });
});

describe("saved searches and notifications", () => {
  test("a search needs a filter, belongs to its employer and stores only cleaned filters", async () => {
    const employer = await employerWith();
    const other = await employerWith();
    const worker1 = await worker("W");
    await rejectsWith(createSavedSearch(worker1.user, { name: "x y", query: "q=plumber", frequency: "DAILY", emailEnabled: true }), /Employer/i);
    await rejectsWith(createSavedSearch(employer, { name: "Empty", query: "sort=recent&page=2", frequency: "DAILY", emailEnabled: true }), /at least one filter/);
    await rejectsWith(createSavedSearch(employer, { name: "Plumbers", query: "q=plumber", frequency: "HOURLY", emailEnabled: true }), /how often|frequency/i);
    const saved = await createSavedSearch(employer, { name: "Plumbers in Karachi", query: "q=plumber&city=Karachi&userId=abc&type=SALARIED&page=4", frequency: "DAILY", emailEnabled: true });
    assert.ok(!saved.query.includes("userId") && !saved.query.includes("page"));
    const [listed] = await listSavedSearches(employer);
    assert.ok(listed.filters.includes("Karachi"));
    assert.deepEqual(await listSavedSearches(other), []);
    await rejectsWith(updateSavedSearch(other, { searchId: saved.id, name: "Mine now", frequency: "OFF", emailEnabled: false }), /not found/i);
    await rejectsWith(deleteSavedSearch(other, saved.id), /not found/i);
    await updateSavedSearch(employer, { searchId: saved.id, name: "Plumbers", frequency: "WEEKLY", emailEnabled: false });
    const [updated] = await listSavedSearches(employer);
    assert.deepEqual([updated.name, updated.frequency, updated.emailEnabled, updated.query], ["Plumbers", "WEEKLY", false, saved.query]);
    await deleteSavedSearch(employer, saved.id);
    assert.equal(await prisma.savedSearch.count(), 0);
  });

  test("only what is new after saving is announced, once, in the app and by email", async () => {
    const employer = await employerWith();
    const already = await worker("Already There");
    const t0 = addDays(new Date(), -1);
    // This worker joined two days ago, before the search was saved.
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "createdAt" = ${addDays(t0, -1).toISOString()}::timestamp, "updatedAt" = ${addDays(t0, -1).toISOString()}::timestamp WHERE "id" = ${already.profile.id}`;
    const search = await createSavedSearch(employer, { name: "Plumbers", query: "q=plumber", frequency: "DAILY", emailEnabled: true }, t0);
    const fresh = await worker("New Plumber", { city: "Lahore" });
    await worker("New Driver", { headline: "Driver" });
    await pause();

    const first = new Date();
    assert.equal(await sendSavedSearchDigests(first), 1);
    const notices = await listNotifications(employer);
    assert.equal(notices.length, 1);
    assert.match(notices[0].title, /1 worker for “Plumbers”/);
    assert.match(notices[0].body, /New match: Plumber, Lahore/);
    assert.equal(notices[0].href, "/candidates?q=plumber");
    // The notice carries the public reference, never the worker's name or contact details.
    const sent = JSON.stringify([notices, testOutbox]);
    for (const secret of ["New Plumber", fresh.user.email, "03001234567"]) assert.ok(!sent.includes(secret), `leaked ${secret}`);
    assert.deepEqual(testOutbox.map((mail) => mail.to), [employer.email]);
    assert.match(testOutbox[0].text ?? "", /saved-searches\/unsubscribe\?token=/);

    // Running again, even much later, announces nothing new.
    assert.equal(await sendSavedSearchDigests(new Date(first.getTime() + 60_000)), 0);
    assert.equal(await sendSavedSearchDigests(addDays(first, 1)), 0);
    assert.equal(await sendSavedSearchDigests(addDays(first, 2)), 0);
    assert.equal((await listNotifications(employer)).length, 1);
    assert.equal(testOutbox.length, 1);

    // The same worker is announced again only for a relevant change: here, new skills.
    // The worker edits their skills two and a half days later (the test clock runs ahead of the database's).
    const edited = new Date(addDays(first, 2).getTime() + 12 * 60 * 60 * 1000);
    await saveCandidateProfile(fresh.user, { headline: "Plumber", summary: "", skills: "pipes, geysers", experienceYears: 3, isPublic: true, workType: "DAILY_WAGE" }, edited);
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "updatedAt" = ${edited.toISOString()}::timestamp WHERE "id" = ${fresh.profile.id}`;
    assert.equal(await sendSavedSearchDigests(addDays(first, 3)), 1);
    assert.match((await listNotifications(employer))[0].body, /Updated their skills/);
    assert.equal(await prisma.savedSearchMatch.count({ where: { savedSearchId: search.id } }), 1);
    assert.equal(await sendSavedSearchDigests(addDays(first, 4)), 0);
  });

  test("frequency, email preference and the unsubscribe link are respected", async () => {
    const employer = await employerWith();
    const t0 = addDays(new Date(), -8);
    const off = await createSavedSearch(employer, { name: "Off", query: "q=plumber", frequency: "OFF", emailEnabled: true }, t0);
    const weekly = await createSavedSearch(employer, { name: "Weekly", query: "q=plumber", frequency: "WEEKLY", emailEnabled: true }, addDays(new Date(), -2));
    const quiet = await createSavedSearch(employer, { name: "Quiet", query: "q=plumber", frequency: "DAILY", emailEnabled: false }, t0);
    const mailed = await createSavedSearch(employer, { name: "Mailed", query: "q=plumber", frequency: "DAILY", emailEnabled: true }, t0);

    // The link turns off email for that one search and nothing else; a forged token does nothing.
    const token = savedSearchUnsubscribeToken(mailed.id);
    assert.equal(await getSavedSearchUnsubscribeState(`${quiet.id}.${token.split(".")[1]}`), null);
    await rejectsWith(unsubscribeSavedSearch("forged.token"), /not valid/);
    assert.deepEqual(await getSavedSearchUnsubscribeState(token), { name: "Mailed", emailEnabled: true });

    await worker("New Plumber");
    await pause();
    const now = new Date();
    // Daily searches are due; the weekly one (checked two days ago) and the one that is off are not.
    assert.equal(await sendSavedSearchDigests(now), 2);
    const titles = (await listNotifications(employer)).map((item) => item.title).sort();
    assert.deepEqual(titles, ["1 worker for “Mailed”", "1 worker for “Quiet”"]);
    assert.equal(testOutbox.length, 1);
    assert.match(testOutbox[0].subject, /Mailed/);
    assert.equal(await prisma.savedSearchMatch.count({ where: { savedSearchId: { in: [off.id, weekly.id] } } }), 0);
    assert.equal(await sendSavedSearchDigests(addDays(now, 6)), 1);
    assert.equal((await listNotifications(employer)).filter((item) => /Weekly/.test(item.title)).length, 1);

    await unsubscribeSavedSearch(token);
    const stored = await prisma.savedSearch.findMany({ orderBy: { name: "asc" }, select: { name: true, emailEnabled: true, frequency: true } });
    assert.deepEqual(stored.map((row) => [row.name, row.emailEnabled, row.frequency]), [["Mailed", false, "DAILY"], ["Off", true, "OFF"], ["Quiet", false, "DAILY"], ["Weekly", true, "WEEKLY"]]);
  });

  test("a lapsed plan, an unconfirmed email or a plan without the category gets no announcement", async () => {
    const basic = await employerWith("EMPLOYER_BASIC");
    const lapsed = await employerWith();
    const unconfirmed = await employerWith();
    const t0 = addDays(new Date(), -1);
    for (const employer of [basic, lapsed, unconfirmed]) await createSavedSearch(employer, { name: "Accountants", query: "q=accountant", frequency: "DAILY", emailEnabled: true }, t0);
    await prisma.subscription.updateMany({ where: { userId: lapsed.id }, data: { currentPeriodEnd: addDays(new Date(), -1) } });
    await prisma.user.update({ where: { id: unconfirmed.id }, data: { emailVerifiedAt: null } });
    // A salaried worker: outside the Basic plan, so the Basic employer must hear nothing.
    await worker("Salaried Accountant", { workType: "SALARIED", headline: "Accountant" });
    await pause();
    assert.equal(await sendSavedSearchDigests(new Date()), 0);
    assert.equal(await prisma.notification.count(), 0);
    assert.equal(testOutbox.length, 0);

    const pro = await employerWith();
    await createSavedSearch(pro, { name: "Accountants", query: "q=accountant", frequency: "DAILY", emailEnabled: false }, t0);
    assert.equal(await sendSavedSearchDigests(new Date()), 1);
    assert.equal(await prisma.notification.count({ where: { userId: pro.id } }), 1);
  });

  test("an immediate search is told when a matching worker becomes available, not for workers who matched all along", async () => {
    const employer = await employerWith();
    const steady = await worker("Steady");
    const mover = await worker("Mover");
    await pause();
    await createSavedSearch(employer, { name: "Free plumbers", query: "q=plumber&availability=SOON", frequency: "IMMEDIATE", emailEnabled: false });
    await pause();
    assert.equal(await notifyImmediateSearches(steady.profile.id), 0);
    await setAvailability(mover.user, { availability: "AVAILABLE_NOW", availableFrom: "", validDays: 7, urgentAvailable: false });
    assert.equal(await notifyImmediateSearches(mover.profile.id), 1);
    assert.equal(await notifyImmediateSearches(mover.profile.id), 0);
    const [notice] = await listNotifications(employer);
    assert.match(notice.body, /New match: Plumber/);
  });

  test("notifications belong to one member", async () => {
    const employer = await employerWith();
    const other = await employerWith();
    await createSavedSearch(employer, { name: "Plumbers", query: "q=plumber", frequency: "DAILY", emailEnabled: false }, addDays(new Date(), -1));
    await worker("New Plumber");
    await pause();
    await sendSavedSearchDigests(new Date());
    const [notice] = await listNotifications(employer);
    assert.deepEqual(await listNotifications(other), []);
    assert.equal(await markNotificationRead(other, notice.id), 0);
    assert.equal(await markAllNotificationsRead(other), 0);
    assert.equal((await listNotifications(employer))[0].readAt, null);
    assert.equal(await markNotificationRead(employer, notice.id), 1);
    await rejectsWith(markNotificationRead(null, notice.id), /log in/);
  });
});
