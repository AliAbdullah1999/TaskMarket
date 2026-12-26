import type { HireType, Prisma, VerificationKind } from "@prisma/client";
import { CITIES, EDUCATION_LEVELS, EMPLOYMENT_TYPES, LANGUAGES, PAGE_SIZE } from "../constants";
import { prisma } from "../db";
import { availabilityWhere } from "./availability";
import { staleCutoff } from "./freshness";
import { WORKER_VERIFICATION_KINDS, verifiedKindsByUser, verifiedWhere } from "./verification";

/**
 * Only these fields ever leave the database for employer search: the technical profile.
 * No name, email, phone, CNIC or account data; contact details are shown by
 * lib/services/unlocks.ts after the employer pays. Free text is passed through
 * redactContact before display.
 */
export const PUBLIC_CANDIDATE_SELECT = {
  id: true,
  headline: true,
  summary: true,
  skills: true,
  experienceYears: true,
  workType: true,
  updatedAt: true,
  availability: true,
  availableFrom: true,
  availabilityExpiresAt: true,
  availabilityUpdatedAt: true,
  urgentAvailable: true,
  preferredHours: true,
  preferredShifts: true,
  preferredCities: true,
  maxTravelKm: true,
  willingToRelocate: true,
  expectedDailyWage: true,
  expectedHourlyRate: true,
  minimumTaskCharge: true,
  expectedMonthlySalary: true,
  employmentStatus: true,
  noticePeriodDays: true,
  preferredEmploymentType: true,
  education: true,
  languages: true,
  certifications: true,
  completeness: true,
  lastConfirmedAt: true,
  user: { select: { city: true } },
} satisfies Prisma.CandidateProfileSelect;

export type PublicCandidate = Prisma.CandidateProfileGetPayload<{ select: typeof PUBLIC_CANDIDATE_SELECT }>;

/**
 * A profile is searchable only while the worker keeps it visible and the account is an
 * active worker with a confirmed email address, so the contact details an employer pays
 * for are ones the worker has proved are theirs.
 */
export const SEARCHABLE_CANDIDATE_WHERE: Prisma.CandidateProfileWhereInput = {
  isPublic: true,
  user: { status: "ACTIVE", userType: "CANDIDATE", emailVerifiedAt: { not: null } },
};

export const CANDIDATE_SORTS = ["recent", "match", "experience", "relevance", "availability", "fresh"] as const;
export type CandidateSort = (typeof CANDIDATE_SORTS)[number];
export const MAX_SEARCH_SKILLS = 5;
export const MAX_SEARCH_CITIES = 5;
export const MAX_KEYWORD_TERMS = 6;
/** Ranking by relevance is done in application code over at most this many profiles. */
export const SKILL_RANK_SCAN_LIMIT = 1000;

export type CandidateSearch = {
  /** Words that must all appear; text inside double quotes must appear exactly as written. */
  q?: string;
  /** One city, or several separated by commas. */
  city?: string;
  /** One skill, or several separated by commas. A profile matches when it has any of them. */
  skill?: string;
  minExperience?: number | null;
  maxExperience?: number | null;
  /** Words or quoted phrases that must not appear in the headline, summary or skills. */
  exclude?: string;
  /** Checks the worker must currently hold: any of IDENTITY, MOBILE, SKILL, EXPERIENCE. */
  verified?: readonly string[];
  /** "SOON" (now, tomorrow or this week) or one availability state. */
  availability?: string;
  /** Used the site within this many days. */
  activeWithinDays?: number | null;
  /** Expected daily wage range. Setting either bound limits the search to daily-wage workers. */
  wageMin?: number | null;
  wageMax?: number | null;
  /** Expected monthly salary range. Setting either bound limits the search to salaried workers. */
  salaryMin?: number | null;
  salaryMax?: number | null;
  employmentType?: string;
  /** The lowest education level wanted. */
  education?: string;
  /** Only workers who list at least one certificate. */
  certified?: boolean;
  language?: string;
  relocate?: boolean;
  /** A city the worker lives in or lists as a preferred work location. */
  workCity?: string;
  minCompleteness?: number | null;
  /** Defaults to "match" when several skills are given, otherwise "recent". */
  sort?: string;
  page?: number;
  /** The worker categories the employer's plan covers. Omitted means every category. */
  allowedWorkTypes?: readonly HireType[];
  /** The employer's own filter: one category, or anything else for all they are allowed. */
  workType?: string;
};

/** Splits the skill box into at most five distinct lower-case skills. */
export function parseSkillTerms(value: string | undefined) {
  const terms = (value ?? "").split(",").map((term) => term.trim().toLowerCase().slice(0, 40)).filter(Boolean);
  return [...new Set(terms)].slice(0, MAX_SEARCH_SKILLS);
}

/**
 * The terms of a keyword box, at most six, each at most 60 characters. Words typed together are
 * one phrase, as the search has always treated them; commas (or double quotes) separate terms,
 * and every term must match.
 */
export function parseKeywordTerms(value: string | undefined) {
  const terms: string[] = [];
  for (const match of (value ?? "").slice(0, 200).matchAll(/"([^"]+)"|([^,]+)/g)) {
    const term = (match[1] ?? match[2] ?? "").replace(/"/g, "").trim().slice(0, 60);
    if (term && !terms.some((item) => item.toLowerCase() === term.toLowerCase())) terms.push(term);
  }
  return terms.slice(0, MAX_KEYWORD_TERMS);
}

export function parseCities(value: string | undefined) {
  const wanted = (value ?? "").split(",").map((item) => item.trim());
  return (CITIES as readonly string[]).filter((city) => wanted.includes(city)).slice(0, MAX_SEARCH_CITIES);
}

const termWhere = (term: string): Prisma.CandidateProfileWhereInput => ({
  OR: [
    { headline: { contains: term, mode: "insensitive" } },
    { summary: { contains: term, mode: "insensitive" } },
    { skillsNormalized: { has: term.toLowerCase() } },
  ],
});

function bound(value: number | null | undefined, max: number) {
  return value != null && Number.isFinite(value) && value > 0 ? Math.min(max, Math.floor(value)) : null;
}

function range(min: number | null, max: number | null) {
  return { not: null, ...(min !== null ? { gte: min } : {}), ...(max !== null ? { lte: max } : {}) };
}

/**
 * Builds the database condition for a search. Every filter is applied by PostgreSQL; the
 * visibility rule and the plan's worker categories are always part of it and cannot be
 * widened by any filter.
 */
export function buildCandidateWhere(search: CandidateSearch, now = new Date()) {
  const terms = parseKeywordTerms(search.q);
  const excluded = parseKeywordTerms(search.exclude);
  const skills = parseSkillTerms(search.skill);
  const cities = parseCities(search.city);
  const minExperience = bound(search.minExperience, 60);
  const maxExperience = bound(search.maxExperience, 60);

  const filters: Prisma.CandidateProfileWhereInput[] = [SEARCHABLE_CANDIDATE_WHERE];
  if (search.allowedWorkTypes) filters.push({ workType: { in: [...search.allowedWorkTypes] } });
  const workType = search.workType === "DAILY_WAGE" || search.workType === "SALARIED" ? search.workType : null;
  if (workType) filters.push({ workType });
  if (cities.length) filters.push({ user: { city: { in: cities } } });
  if (minExperience !== null) filters.push({ experienceYears: { gte: minExperience } });
  if (maxExperience !== null) filters.push({ experienceYears: { lte: maxExperience } });
  if (skills.length) filters.push({ skillsNormalized: { hasSome: skills } });
  for (const term of terms) filters.push(termWhere(term));
  for (const term of excluded) filters.push({ NOT: termWhere(term) });

  const kinds = WORKER_VERIFICATION_KINDS.filter((kind) => search.verified?.includes(kind));
  for (const kind of kinds) filters.push({ user: { verificationRequests: { some: verifiedWhere(kind as VerificationKind, now) } } });

  const availability = search.availability ? availabilityWhere(search.availability, now) : null;
  if (availability) filters.push(availability);

  const activeDays = bound(search.activeWithinDays, 365);
  if (activeDays !== null) filters.push({ user: { lastActiveAt: { gte: new Date(now.getTime() - activeDays * 86_400_000) } } });

  // Daily wages and monthly salaries are different things, so each range applies to its own category only.
  const wageMin = bound(search.wageMin, 1_000_000);
  const wageMax = bound(search.wageMax, 1_000_000);
  if (wageMin !== null || wageMax !== null) filters.push({ workType: "DAILY_WAGE", expectedDailyWage: range(wageMin, wageMax) });
  const salaryMin = bound(search.salaryMin, 5_000_000);
  const salaryMax = bound(search.salaryMax, 5_000_000);
  if (salaryMin !== null || salaryMax !== null) filters.push({ workType: "SALARIED", expectedMonthlySalary: range(salaryMin, salaryMax) });

  const employmentType = EMPLOYMENT_TYPES.find((item) => item === search.employmentType);
  if (employmentType) filters.push({ preferredEmploymentType: employmentType });
  const educationIndex = (EDUCATION_LEVELS as readonly string[]).indexOf(search.education ?? "");
  if (educationIndex > 0) filters.push({ education: { in: EDUCATION_LEVELS.slice(educationIndex) } });
  if (search.certified) filters.push({ certifications: { isEmpty: false } });
  const language = LANGUAGES.find((item) => item === search.language);
  if (language) filters.push({ languages: { has: language } });
  if (search.relocate) filters.push({ willingToRelocate: true });
  const workCity = (CITIES as readonly string[]).find((item) => item === search.workCity);
  if (workCity) filters.push({ OR: [{ user: { city: workCity } }, { preferredCities: { has: workCity } }] });
  const minCompleteness = bound(search.minCompleteness, 100);
  if (minCompleteness !== null) filters.push({ completeness: { gte: minCompleteness } });

  return { where: { AND: filters } satisfies Prisma.CandidateProfileWhereInput, terms, skills };
}

type OrderBy = Prisma.CandidateProfileOrderByWithRelationInput[];
const recentFirst: OrderBy = [{ updatedAt: "desc" }, { id: "asc" }];

function resolveSort(requested: string | undefined, skills: string[], terms: string[]): CandidateSort {
  const sort = (CANDIDATE_SORTS as readonly string[]).includes(requested ?? "") ? (requested as CandidateSort) : null;
  if (sort === "experience" || sort === "availability" || sort === "fresh") return sort;
  // Ranking by matching skills only means something with two or more skills.
  if (skills.length > 1) return sort ?? "match";
  if (sort === "relevance" && (skills.length || terms.length)) return "relevance";
  return "recent";
}

export async function searchCandidates(search: CandidateSearch, now = new Date()) {
  const { where, terms, skills } = buildCandidateWhere(search, now);
  const sort = resolveSort(search.sort, skills, terms);
  const cutoff = staleCutoff(now);

  const total = await prisma.candidateProfile.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(search.page ?? 1)), pageCount);
  const skip = (page - 1) * PAGE_SIZE;
  const done = (items: PublicCandidate[]) => ({ items, total, page, pageCount, skills, terms, sort });

  if (sort === "match" || sort === "relevance") {
    // Most matching skills first, then a keyword in the headline; profiles awaiting the
    // worker's confirmation come after current ones. Ties keep the most recently updated first.
    const rows = await prisma.candidateProfile.findMany({ where, orderBy: recentFirst, take: SKILL_RANK_SCAN_LIMIT, select: { id: true, skillsNormalized: true, headline: true, lastConfirmedAt: true } });
    const lowered = terms.map((term) => term.toLowerCase());
    const score = (row: (typeof rows)[number]) => {
      const headline = (row.headline ?? "").toLowerCase();
      const hits = skills.filter((term) => row.skillsNormalized.includes(term)).length * 10 + lowered.filter((term) => headline.includes(term)).length * 3;
      return row.lastConfirmedAt < cutoff ? hits - 1000 : hits;
    };
    const ids = rows.map((row) => ({ id: row.id, score: score(row) })).sort((a, b) => b.score - a.score).slice(skip, skip + PAGE_SIZE).map((row) => row.id);
    const found = await prisma.candidateProfile.findMany({ where: { AND: [where, { id: { in: ids } }] }, select: PUBLIC_CANDIDATE_SELECT });
    const byId = new Map(found.map((item) => [item.id, item]));
    return done(ids.flatMap((id) => byId.get(id) ?? []));
  }

  const orderBy: OrderBy =
    sort === "experience" ? [{ experienceYears: { sort: "desc", nulls: "last" } }, ...recentFirst]
    : sort === "availability" ? [{ availability: { sort: "asc", nulls: "last" } }, ...recentFirst]
    : sort === "fresh" ? [{ lastConfirmedAt: "desc" }, { id: "asc" }]
    : recentFirst;
  const load = (extra: Prisma.CandidateProfileWhereInput | null, from: number, take: number) =>
    prisma.candidateProfile.findMany({ where: extra ? { AND: [where, extra] } : where, select: PUBLIC_CANDIDATE_SELECT, orderBy, skip: from, take });

  // Stale profiles keep their place in the database but rank after current ones: the page
  // is cut from two ordered segments, current first, each fetched with its own offset.
  const currentTotal = sort === "fresh" ? total : await prisma.candidateProfile.count({ where: { AND: [where, { lastConfirmedAt: { gte: cutoff } }] } });
  if (currentTotal === total) return done(await load(null, skip, PAGE_SIZE));
  const current = skip < currentTotal ? await load({ lastConfirmedAt: { gte: cutoff } }, skip, PAGE_SIZE) : [];
  const room = PAGE_SIZE - current.length;
  const stale = room > 0 ? await load({ lastConfirmedAt: { lt: cutoff } }, Math.max(0, skip - currentTotal), room) : [];
  return done([...current, ...stale]);
}

/** One searchable profile; with `allowedWorkTypes`, only when the employer's plan covers the worker's category. */
export function getSearchableCandidate(profileId: string, allowedWorkTypes?: readonly HireType[]) {
  return prisma.candidateProfile.findFirst({
    where: { AND: [{ id: profileId }, SEARCHABLE_CANDIDATE_WHERE, allowedWorkTypes ? { workType: { in: [...allowedWorkTypes] } } : {}] },
    select: PUBLIC_CANDIDATE_SELECT,
  });
}

/** Several searchable profiles in the order asked for, under the same rules as the search. Used by the comparison. */
export async function getSearchableCandidates(profileIds: string[], allowedWorkTypes?: readonly HireType[]) {
  const ids = [...new Set(profileIds.filter(Boolean))];
  if (!ids.length) return [];
  const rows = await prisma.candidateProfile.findMany({
    where: { AND: [{ id: { in: ids } }, SEARCHABLE_CANDIDATE_WHERE, allowedWorkTypes ? { workType: { in: [...allowedWorkTypes] } } : {}] },
    select: PUBLIC_CANDIDATE_SELECT,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export type ActivityBucket = "WEEK" | "MONTH" | "OLDER" | null;
export const activityLabels: Record<Exclude<ActivityBucket, null>, string> = { WEEK: "Active this week", MONTH: "Active this month", OLDER: "Not active recently" };

/**
 * What employers are shown about the accounts behind a page of profiles, in two queries
 * for the whole page: which checks each worker holds, and roughly how recently they used
 * the site. The exact time and the account id never leave this function.
 */
export async function getWorkerSignals(profileIds: string[], now = new Date()) {
  const signals = new Map<string, { verified: VerificationKind[]; activity: ActivityBucket }>();
  if (!profileIds.length) return signals;
  const rows = await prisma.candidateProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, userId: true, user: { select: { lastActiveAt: true } } } });
  const verified = await verifiedKindsByUser(rows.map((row) => row.userId), now);
  for (const row of rows) {
    const days = row.user.lastActiveAt ? (now.getTime() - row.user.lastActiveAt.getTime()) / 86_400_000 : null;
    signals.set(row.id, { verified: verified.get(row.userId) ?? [], activity: days === null ? null : days <= 7 ? "WEEK" : days <= 30 ? "MONTH" : "OLDER" });
  }
  return signals;
}

/** A short public reference for a worker whose name is hidden, e.g. "W-7F3K2A". */
export function workerRef(profileId: string) {
  return `W-${profileId.slice(-6).toUpperCase()}`;
}
