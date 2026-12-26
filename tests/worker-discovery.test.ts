import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { describeSearch, normalizeSearchParams, searchQueryString, toCandidateSearch } from "../lib/candidate-search-params";
import { reconfirmDays } from "../lib/constants";
import { testOutbox } from "../lib/email";
import { effectiveAvailability, expireAvailability, setAvailability } from "../lib/services/availability";
import { getSearchableCandidates, getWorkerSignals, searchCandidates } from "../lib/services/candidates";
import { confirmProfile, confirmProfileWithToken, freshnessOf, getCompleteness, getConfirmTokenState, sendReconfirmReminders, touchLastActive } from "../lib/services/freshness";
import { runDailyMaintenance } from "../lib/services/maintenance";
import { type CandidateDetailsInput, saveCandidateProfile } from "../lib/services/profiles";
import { addDays } from "../lib/time";
import { createUser, prisma, rejectsWith, resetDb, workerNames } from "./helpers";

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
  delete process.env.WORKER_REMINDER_EMAILS;
});
after(() => prisma.$disconnect());

const noDetails: CandidateDetailsInput = {
  preferredHours: "", preferredShifts: [], preferredCities: [], maxTravelKm: null, willingToRelocate: false,
  expectedDailyWage: null, expectedHourlyRate: null, minimumTaskCharge: null,
  expectedMonthlySalary: null, employmentStatus: "", noticePeriodDays: null, preferredEmploymentType: "",
  education: "", languages: [], certifications: "",
};

type WorkerOptions = { name: string; headline?: string; summary?: string; skills?: string; years?: number | null; city?: string; workType?: "DAILY_WAGE" | "SALARIED"; isPublic?: boolean; details?: Partial<CandidateDetailsInput>; now?: Date };

async function worker(options: WorkerOptions) {
  const user = await createUser("CANDIDATE", { fullName: options.name, city: options.city ?? "Karachi" });
  await saveCandidateProfile(user, {
    headline: options.headline ?? "Electrician",
    summary: options.summary ?? "",
    skills: options.skills ?? "wiring",
    experienceYears: options.years === undefined ? 3 : options.years,
    isPublic: options.isPublic ?? true,
    workType: options.workType ?? "DAILY_WAGE",
    details: { ...noDetails, ...options.details },
  }, options.now);
  const profile = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } });
  return { user, profile };
}

const names = async (search: Parameters<typeof searchCandidates>[0], now?: Date) => (await workerNames((await searchCandidates(search, now)).items)).sort();

describe("advanced worker search", () => {
  test("comma-separated keywords are ANDed, words typed together are an exact phrase and excluded words remove profiles", async () => {
    await worker({ name: "A", headline: "House electrician", summary: "Solar panel installation and UPS repair" });
    await worker({ name: "B", headline: "Industrial electrician", summary: "Panel boards for factories" });
    await worker({ name: "C", headline: "Electrician helper", summary: "Trainee, solar panel cleaning" });
    assert.deepEqual(await names({ q: "electrician, panel" }), ["A", "B", "C"]);
    assert.deepEqual(await names({ q: "electrician, solar" }), ["A", "C"]);
    assert.deepEqual(await names({ q: "electrician panel" }), []);
    assert.deepEqual(await names({ q: "solar panel" }), ["A", "C"]);
    assert.deepEqual(await names({ q: "\"solar panel installation\"" }), ["A"]);
    assert.deepEqual(await names({ q: "\"panel solar\"" }), []);
    assert.deepEqual(await names({ q: "electrician", exclude: "helper" }), ["A", "B"]);
    assert.deepEqual(await names({ q: "electrician", exclude: "helper, factories" }), ["A"]);
  });

  test("filters combine: cities, experience range, education, language, certificates, relocation and work location", async () => {
    await worker({ name: "Lahore Senior", city: "Lahore", years: 12, details: { education: "DIPLOMA", languages: ["Urdu", "English"], certifications: "DAE Electrical", willingToRelocate: true, preferredCities: ["Karachi", "Multan"] } });
    await worker({ name: "Karachi Junior", city: "Karachi", years: 2, details: { education: "MATRIC", languages: ["Urdu", "Sindhi"] } });
    await worker({ name: "Multan Mid", city: "Multan", years: 6, details: { education: "INTERMEDIATE", languages: ["Urdu", "Saraiki"], certifications: "Safety course" } });
    assert.deepEqual(await names({ city: "Lahore,Multan" }), ["Lahore Senior", "Multan Mid"]);
    assert.deepEqual(await names({ minExperience: 3, maxExperience: 8 }), ["Multan Mid"]);
    assert.deepEqual(await names({ education: "INTERMEDIATE" }), ["Lahore Senior", "Multan Mid"]);
    assert.deepEqual(await names({ language: "Sindhi" }), ["Karachi Junior"]);
    assert.deepEqual(await names({ certified: true }), ["Lahore Senior", "Multan Mid"]);
    assert.deepEqual(await names({ relocate: true }), ["Lahore Senior"]);
    assert.deepEqual(await names({ workCity: "Karachi" }), ["Karachi Junior", "Lahore Senior"]);
    assert.deepEqual(await names({ city: "Lahore,Multan", certified: true, education: "DIPLOMA", language: "English", minExperience: 10 }), ["Lahore Senior"]);
    assert.deepEqual(await names({ city: "Lahore", language: "Sindhi" }), []);
  });

  test("pay is kept per kind of work: a salaried worker has no daily wage and the pay filters never mix the two", async () => {
    const daily = await worker({ name: "Daily", workType: "DAILY_WAGE", details: { expectedDailyWage: 2500, expectedHourlyRate: 350, minimumTaskCharge: 800, expectedMonthlySalary: 90000, employmentStatus: "EMPLOYED", noticePeriodDays: 30, preferredEmploymentType: "FULL_TIME" } });
    const salaried = await worker({ name: "Salaried", workType: "SALARIED", headline: "Accountant", details: { expectedDailyWage: 2500, expectedHourlyRate: 350, minimumTaskCharge: 800, expectedMonthlySalary: 90000, employmentStatus: "EMPLOYED", noticePeriodDays: 30, preferredEmploymentType: "FULL_TIME" } });
    const d = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: daily.profile.id } });
    const s = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: salaried.profile.id } });
    assert.deepEqual([d.expectedDailyWage, d.expectedHourlyRate, d.minimumTaskCharge, d.expectedMonthlySalary, d.employmentStatus, d.noticePeriodDays, d.preferredEmploymentType], [2500, 350, 800, null, null, null, null]);
    assert.deepEqual([s.expectedDailyWage, s.expectedHourlyRate, s.minimumTaskCharge, s.expectedMonthlySalary, s.employmentStatus, s.noticePeriodDays, s.preferredEmploymentType], [null, null, null, 90000, "EMPLOYED", 30, "FULL_TIME"]);

    assert.deepEqual(await names({ wageMin: 2000, wageMax: 3000 }), ["Daily"]);
    assert.deepEqual(await names({ wageMin: 3000 }), []);
    assert.deepEqual(await names({ salaryMin: 50000, salaryMax: 100000 }), ["Salaried"]);
    assert.deepEqual(await names({ employmentType: "FULL_TIME" }), ["Salaried"]);

    // A plan that covers daily-wage workers only can never reach a salaried worker through a salary filter.
    const basic = ["DAILY_WAGE"] as const;
    assert.deepEqual(await names({ allowedWorkTypes: basic }), ["Daily"]);
    assert.deepEqual(await names({ allowedWorkTypes: basic, salaryMin: 1 }), []);
    assert.deepEqual(await names({ allowedWorkTypes: basic, workType: "SALARIED" }), []);
    assert.deepEqual(await names({ allowedWorkTypes: basic, employmentType: "FULL_TIME" }), []);
    assert.deepEqual((await getSearchableCandidates([daily.profile.id, salaried.profile.id], basic)).map((row) => row.id), [daily.profile.id]);

    await rejectsWith(saveCandidateProfile(daily.user, { headline: "x", summary: "", skills: "", experienceYears: null, isPublic: true, workType: "DAILY_WAGE", details: { ...noDetails, expectedDailyWage: -5 } }), /whole number between/);
  });

  test("results stay free of contact details and account fields with every new field selected", async () => {
    const { user, profile } = await worker({ name: "Private Name", details: { preferredHours: "Call 03001234567 after 5", certifications: "DAE" } });
    await touchLastActive({ id: user.id, lastActiveAt: null });
    const result = await searchCandidates({});
    assert.deepEqual(Object.keys(result.items[0].user), ["city"]);
    const text = JSON.stringify([result, await getSearchableCandidates([profile.id]), [...(await getWorkerSignals([profile.id])).entries()]]);
    for (const secret of [user.email, "Private Name", user.id, "lastActiveAt", "passwordHash"]) assert.ok(!text.includes(secret), `leaked ${secret}`);
    assert.ok(!("userId" in result.items[0]));
  });

  test("hidden and suspended workers are excluded whatever the filters; pagination is stable", async () => {
    const now = new Date();
    for (let index = 1; index <= 14; index += 1) await worker({ name: `W${String(index).padStart(2, "0")}`, years: index });
    await worker({ name: "Hidden", isPublic: false, years: 20 });
    const suspended = await worker({ name: "Suspended", years: 20 });
    await prisma.user.update({ where: { id: suspended.user.id }, data: { status: "SUSPENDED" } });
    const first = await searchCandidates({ sort: "experience" }, now);
    const second = await searchCandidates({ sort: "experience", page: 2 }, now);
    assert.equal(first.total, 14);
    assert.equal(first.pageCount, 2);
    const all = [...(await workerNames(first.items)), ...(await workerNames(second.items))];
    assert.equal(new Set(all).size, 14);
    assert.equal(all[0], "W14");
    assert.ok(!all.includes("Hidden") && !all.includes("Suspended"));
    assert.equal((await searchCandidates({ minExperience: 20 }, now)).total, 0);
    assert.equal((await searchCandidates({ page: 99 }, now)).page, 2);
  });

  test("last-active filter and activity badge come from sign-in activity, at most one write an hour", async () => {
    const now = new Date();
    const recent = await worker({ name: "Recent" });
    const old = await worker({ name: "Old" });
    await worker({ name: "Never" });
    assert.equal(await touchLastActive({ id: recent.user.id, lastActiveAt: null }, now), true);
    assert.equal(await touchLastActive({ id: recent.user.id, lastActiveAt: now }, new Date(now.getTime() + 60_000)), false);
    await prisma.user.update({ where: { id: old.user.id }, data: { lastActiveAt: addDays(now, -20) } });
    assert.deepEqual(await names({ activeWithinDays: 7 }, now), ["Recent"]);
    assert.deepEqual(await names({ activeWithinDays: 30 }, now), ["Old", "Recent"]);
    const signals = await getWorkerSignals([recent.profile.id, old.profile.id], now);
    assert.deepEqual([signals.get(recent.profile.id)?.activity, signals.get(old.profile.id)?.activity], ["WEEK", "MONTH"]);
  });

  test("the search address is cleaned: unknown values are dropped and a pay range is removed as one filter", () => {
    const params = normalizeSearchParams({ q: " plumber ", city: ["Lahore", "Atlantis"], verified: "identity,ADMIN", availability: "WHENEVER", wageMin: "1,500", wageMax: "abc", sort: "password", education: "NONE", page: "3", userId: "x" });
    assert.deepEqual([params.q, params.city, params.verified, params.availability, params.wageMin, params.wageMax, params.sort, params.education], ["plumber", "Lahore", "IDENTITY", "", "1500", "", "", ""]);
    assert.ok(!("userId" in params) && !("page" in params));
    const search = toCandidateSearch(params);
    assert.ok(!("allowedWorkTypes" in search));
    const ranged = normalizeSearchParams({ wageMin: "1000", wageMax: "2000", q: "mason" });
    assert.equal(describeSearch(ranged).length, 2);
    assert.equal(searchQueryString(ranged, "wageMin"), "q=mason");
  });
});

describe("availability", () => {
  test("a worker states availability, it shows in search, and it lapses by itself", async () => {
    const now = new Date();
    const free = await worker({ name: "Free" });
    const busy = await worker({ name: "Busy" });
    const later = await worker({ name: "Later" });
    await worker({ name: "Silent" });
    const employer = await createUser("EMPLOYER");
    await rejectsWith(setAvailability(employer, { availability: "AVAILABLE_NOW", availableFrom: "", validDays: 7, urgentAvailable: false }, now), /Only worker accounts/);
    await rejectsWith(setAvailability(free.user, { availability: "SOMETIME", availableFrom: "", validDays: 7, urgentAvailable: false }, now), /Choose your availability/);
    await rejectsWith(setAvailability(free.user, { availability: "AVAILABLE_NOW", availableFrom: "", validDays: 400, urgentAvailable: false }, now), /between 1 and 60 days/);
    await rejectsWith(setAvailability(later.user, { availability: "AVAILABLE_FROM_DATE", availableFrom: "", validDays: 7, urgentAvailable: false }, now), /date you are available from/);
    await rejectsWith(setAvailability(later.user, { availability: "AVAILABLE_FROM_DATE", availableFrom: "2020-01-01", validDays: 7, urgentAvailable: false }, now), /cannot be in the past/);

    const before = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: free.profile.id } });
    await setAvailability(free.user, { availability: "AVAILABLE_NOW", availableFrom: "", validDays: 7, urgentAvailable: true }, now);
    await setAvailability(busy.user, { availability: "CURRENTLY_WORKING", availableFrom: "", validDays: 30, urgentAvailable: false }, now);
    const from = addDays(now, 10).toISOString().slice(0, 10);
    await setAvailability(later.user, { availability: "AVAILABLE_FROM_DATE", availableFrom: from, validDays: 14, urgentAvailable: false }, now);
    // Stating availability is not an edit of the profile: the "updated" date employers see does not move.
    const stored = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: free.profile.id } });
    assert.equal(stored.updatedAt.getTime(), before.updatedAt.getTime());
    assert.deepEqual([stored.availability, stored.urgentAvailable], ["AVAILABLE_NOW", true]);

    assert.deepEqual(await names({ availability: "SOON" }, now), ["Free"]);
    assert.deepEqual(await names({ availability: "AVAILABLE_NOW" }, now), ["Free"]);
    assert.deepEqual(await names({ availability: "CURRENTLY_WORKING" }, now), ["Busy"]);
    assert.deepEqual(await names({ availability: "AVAILABLE_FROM_DATE" }, now), ["Later"]);
    assert.equal((await workerNames((await searchCandidates({ sort: "availability" }, now)).items))[0], "Free");

    // Eight days on, "available now" has lapsed everywhere without any job having run.
    const week = addDays(now, 8);
    assert.deepEqual(await names({ availability: "SOON" }, week), []);
    assert.equal(effectiveAvailability(stored, week), null);
    // Twelve days on, the worker who gave a start date is available.
    assert.deepEqual(await names({ availability: "SOON" }, addDays(now, 12)), ["Later"]);

    const tidy = await expireAvailability(addDays(now, 12));
    assert.deepEqual(tidy, { expired: 1, started: 1 });
    const cleared = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: free.profile.id } });
    assert.deepEqual([cleared.availability, cleared.availabilityExpiresAt], [null, null]);
    assert.equal((await prisma.candidateProfile.findUniqueOrThrow({ where: { id: later.profile.id } })).availability, "AVAILABLE_NOW");
  });
});

describe("profile freshness", () => {
  test("stale profiles rank after current ones, are never removed, and one click restores them", async () => {
    const start = new Date();
    const oldTime = addDays(start, -(reconfirmDays() + 5));
    const stale = await worker({ name: "Stale", years: 30, now: oldTime });
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "lastConfirmedAt" = ${oldTime.toISOString()}::timestamp WHERE "id" = ${stale.profile.id}`;
    await worker({ name: "Fresh", years: 1 });
    const now = new Date();
    assert.equal(freshnessOf(oldTime, now), "NEEDS_CONFIRMATION");
    assert.equal(freshnessOf(addDays(now, -reconfirmDays() * 4), now), "INACTIVE");
    assert.equal(freshnessOf(addDays(now, -2), now), "RECENT");

    // Even sorted by experience, where the stale worker would be first, the current profile leads.
    assert.deepEqual(await workerNames((await searchCandidates({ sort: "experience" }, now)).items), ["Fresh", "Stale"]);
    assert.deepEqual(await workerNames((await searchCandidates({}, now)).items), ["Fresh", "Stale"]);
    assert.equal((await searchCandidates({}, now)).total, 2);

    const employer = await createUser("EMPLOYER");
    await rejectsWith(confirmProfile(employer, now), /Only worker accounts/);
    const result = await confirmProfile(stale.user, now);
    assert.equal(result.wasStale, true);
    assert.deepEqual(await workerNames((await searchCandidates({ sort: "experience" }, now)).items), ["Stale", "Fresh"]);
    const stored = await prisma.candidateProfile.findUniqueOrThrow({ where: { id: stale.profile.id } });
    assert.ok(stored.reactivatedAt && stored.isPublic);
  });

  test("a stale worker is reminded once, can confirm from the email link once, and nothing is deleted", async () => {
    const now = new Date();
    const oldTime = addDays(now, -(reconfirmDays() + 1));
    const stale = await worker({ name: "Stale" });
    const hidden = await worker({ name: "Hidden", isPublic: false });
    const current = await worker({ name: "Current" });
    for (const id of [stale.profile.id, hidden.profile.id]) await prisma.$executeRaw`UPDATE "CandidateProfile" SET "lastConfirmedAt" = ${oldTime.toISOString()}::timestamp WHERE "id" = ${id}`;

    assert.equal(await sendReconfirmReminders(now), 1);
    assert.equal(await sendReconfirmReminders(addDays(now, 1)), 0);
    assert.deepEqual(testOutbox.map((mail) => mail.to), [stale.user.email]);
    assert.equal(await prisma.notification.count({ where: { userId: stale.user.id, kind: "RECONFIRM" } }), 1);
    assert.equal(await prisma.notification.count({ where: { userId: { in: [hidden.user.id, current.user.id] } } }), 0);
    assert.equal(await prisma.candidateProfile.count(), 3);
    assert.equal(await prisma.user.count({ where: { status: "ACTIVE" } }), 3);

    const token = decodeURIComponent(/token=([^\s]+)/.exec(testOutbox[0].text ?? "")![1]);
    assert.equal(await getConfirmTokenState(`${token}x`), null);
    assert.equal(await getConfirmTokenState(`${current.profile.id}.${token.split(".")[1]}`), null);
    assert.deepEqual(await getConfirmTokenState(token), { headline: "Electrician" });
    await rejectsWith(confirmProfileWithToken("nonsense", now), /no longer valid/);
    const confirmed = await confirmProfileWithToken(token, now);
    assert.equal(confirmed.profileId, stale.profile.id);
    await rejectsWith(confirmProfileWithToken(token, now), /already been used|no longer valid/);
    assert.equal(freshnessOf((await prisma.candidateProfile.findUniqueOrThrow({ where: { id: stale.profile.id } })).lastConfirmedAt, now), "RECENT");
  });

  test("with WORKER_REMINDER_EMAILS=off the reminder stays inside the app", async () => {
    process.env.WORKER_REMINDER_EMAILS = "off";
    const now = new Date();
    const stale = await worker({ name: "Stale" });
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "lastConfirmedAt" = ${addDays(now, -100).toISOString()}::timestamp WHERE "id" = ${stale.profile.id}`;
    const result = await runDailyMaintenance(now);
    assert.equal(result.reconfirmReminders, 1);
    assert.equal(testOutbox.length, 0);
    assert.equal(await prisma.notification.count({ where: { userId: stale.user.id } }), 1);
  });

  test("completeness follows what the worker filled in and is stored for the search filter", async () => {
    const bare = await worker({ name: "Bare", headline: "", skills: "", years: null });
    const full = await worker({ name: "Full", summary: "Ten years of house wiring.", skills: "wiring, solar, ups", details: { expectedDailyWage: 2000, education: "MATRIC", languages: ["Urdu"], preferredShifts: ["DAY"] } });
    await setAvailability(full.user, { availability: "AVAILABLE_NOW", availableFrom: "", validDays: 7, urgentAvailable: false });
    const low = await getCompleteness(bare.user.id);
    const high = await getCompleteness(full.user.id);
    assert.ok(low.score < 30 && high.score >= 80, `${low.score} / ${high.score}`);
    assert.equal((await prisma.candidateProfile.findUniqueOrThrow({ where: { id: full.profile.id } })).completeness, high.score);
    assert.deepEqual(await names({ minCompleteness: 70 }), ["Full"]);
  });
});
