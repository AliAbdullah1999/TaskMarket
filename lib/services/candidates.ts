import type { HireType, Prisma } from "@prisma/client";
import { PAGE_SIZE } from "../constants";
import { prisma } from "../db";

/**
 * Only these fields ever leave the database for employer search: the technical profile.
 * No name, email, phone or account data; those are shown by lib/services/unlocks.ts after
 * the employer pays. Free text is passed through redactContact before display.
 */
export const PUBLIC_CANDIDATE_SELECT = {
  id: true,
  headline: true,
  summary: true,
  skills: true,
  experienceYears: true,
  workType: true,
  updatedAt: true,
  user: { select: { city: true } },
} satisfies Prisma.CandidateProfileSelect;

/**
 * A profile is searchable only while the worker keeps it visible and the account is an
 * active worker with a confirmed email address, so the contact details an employer pays
 * for are ones the worker has proved are theirs.
 */
export const SEARCHABLE_CANDIDATE_WHERE: Prisma.CandidateProfileWhereInput = {
  isPublic: true,
  user: { status: "ACTIVE", userType: "CANDIDATE", emailVerifiedAt: { not: null } },
};

export const CANDIDATE_SORTS = ["recent", "match", "experience"] as const;
export type CandidateSort = (typeof CANDIDATE_SORTS)[number];
export const MAX_SEARCH_SKILLS = 5;
/** Ranking by number of matching skills is done in application code over at most this many profiles. */
export const SKILL_RANK_SCAN_LIMIT = 1000;

export type CandidateSearch = {
  q?: string;
  city?: string;
  /** One skill, or several separated by commas. A profile matches when it has any of them. */
  skill?: string;
  minExperience?: number | null;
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

export async function searchCandidates(search: CandidateSearch) {
  const q = (search.q ?? "").trim().slice(0, 100);
  const skills = parseSkillTerms(search.skill);
  const city = (search.city ?? "").trim();
  const minExperience = search.minExperience != null && search.minExperience > 0 ? Math.min(60, search.minExperience) : null;
  const requested = (CANDIDATE_SORTS as readonly string[]).includes(search.sort ?? "") ? (search.sort as CandidateSort) : null;
  // Ranking by matching skills only means something with two or more skills.
  const sort: CandidateSort = skills.length > 1 ? requested ?? "match" : requested === "experience" ? "experience" : "recent";

  const filters: Prisma.CandidateProfileWhereInput[] = [SEARCHABLE_CANDIDATE_WHERE];
  if (search.allowedWorkTypes) filters.push({ workType: { in: [...search.allowedWorkTypes] } });
  const workType = search.workType === "DAILY_WAGE" || search.workType === "SALARIED" ? search.workType : null;
  if (workType) filters.push({ workType });
  if (city) filters.push({ user: { city } });
  if (minExperience !== null) filters.push({ experienceYears: { gte: minExperience } });
  if (skills.length) filters.push({ skillsNormalized: { hasSome: skills } });
  if (q) {
    filters.push({
      OR: [
        { headline: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } },
        { skillsNormalized: { has: q.toLowerCase() } },
      ],
    });
  }
  const where: Prisma.CandidateProfileWhereInput = { AND: filters };
  const recentFirst: Prisma.CandidateProfileOrderByWithRelationInput[] = [{ updatedAt: "desc" }, { id: "asc" }];

  const total = await prisma.candidateProfile.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(search.page ?? 1)), pageCount);
  const skip = (page - 1) * PAGE_SIZE;

  if (sort === "match") {
    // Profiles with more of the requested skills come first; ties keep the most recently updated first.
    const rows = await prisma.candidateProfile.findMany({ where, orderBy: recentFirst, take: SKILL_RANK_SCAN_LIMIT, select: { id: true, skillsNormalized: true } });
    const count = (row: { skillsNormalized: string[] }) => skills.filter((term) => row.skillsNormalized.includes(term)).length;
    const ids = rows.map((row) => ({ id: row.id, hits: count(row) })).sort((a, b) => b.hits - a.hits).slice(skip, skip + PAGE_SIZE).map((row) => row.id);
    const found = await prisma.candidateProfile.findMany({ where: { AND: [where, { id: { in: ids } }] }, select: PUBLIC_CANDIDATE_SELECT });
    const byId = new Map(found.map((item) => [item.id, item]));
    const items = ids.flatMap((id) => byId.get(id) ?? []);
    return { items, total, page, pageCount, skills, sort };
  }

  const items = await prisma.candidateProfile.findMany({
    where,
    select: PUBLIC_CANDIDATE_SELECT,
    orderBy: sort === "experience" ? [{ experienceYears: { sort: "desc", nulls: "last" } }, ...recentFirst] : recentFirst,
    skip,
    take: PAGE_SIZE,
  });
  return { items, total, page, pageCount, skills, sort };
}

/** One searchable profile; with `allowedWorkTypes`, only when the employer's plan covers the worker's category. */
export function getSearchableCandidate(profileId: string, allowedWorkTypes?: readonly HireType[]) {
  return prisma.candidateProfile.findFirst({
    where: { AND: [{ id: profileId }, SEARCHABLE_CANDIDATE_WHERE, allowedWorkTypes ? { workType: { in: [...allowedWorkTypes] } } : {}] },
    select: PUBLIC_CANDIDATE_SELECT,
  });
}

/** A short public reference for a worker whose name is hidden, e.g. "W-7F3K2A". */
export function workerRef(profileId: string) {
  return `W-${profileId.slice(-6).toUpperCase()}`;
}
