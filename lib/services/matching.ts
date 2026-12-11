import { prisma } from "../db";
import { canSearchCandidates, publicJobWhere } from "../entitlements";
import { fail } from "../errors";
import { scoreMatch } from "../matching";
import { PUBLIC_CANDIDATE_SELECT, SEARCHABLE_CANDIDATE_WHERE } from "./candidates";
import type { Actor } from "./jobs";

/**
 * Ranking happens in application code over a bounded window of recent rows. That is
 * simple and fine at the current size of the marketplace; once there are more open jobs
 * or public profiles than these limits, move the ranking into the database.
 */
export const JOB_SCAN_LIMIT = 300;
export const CANDIDATE_SCAN_LIMIT = 500;

const JOB_CARD_SELECT = {
  id: true,
  title: true,
  category: true,
  city: true,
  employmentType: true,
  workplaceType: true,
  salaryMin: true,
  salaryMax: true,
  createdAt: true,
  employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } },
} as const;

/** What a candidate's own profile contributes to matching. */
export async function getCandidateMatchProfile(candidateId: string) {
  const [profile, user, categories] = await Promise.all([
    prisma.candidateProfile.findUnique({ where: { userId: candidateId }, select: { skills: true, headline: true } }),
    prisma.user.findUnique({ where: { id: candidateId }, select: { city: true } }),
    prisma.job.findMany({ where: { applications: { some: { candidateId } } }, select: { category: true }, distinct: ["category"] }),
  ]);
  return {
    skills: profile?.skills ?? [],
    headline: profile?.headline ?? null,
    city: user?.city ?? null,
    pastCategories: categories.map((job) => job.category),
  };
}

/**
 * Open public jobs the candidate has not applied to, best fit first. Returns nothing when
 * the candidate has given us nothing to match on, so the page can ask for profile skills
 * instead of showing arbitrary jobs as "recommended".
 */
export async function getRecommendedJobs(candidateId: string, now = new Date(), limit = 5) {
  const me = await getCandidateMatchProfile(candidateId);
  if (!me.skills.length && !me.headline && !me.pastCategories.length) return [];
  const jobs = await prisma.job.findMany({
    where: { AND: [publicJobWhere(now), { applications: { none: { candidateId } } }] },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: JOB_SCAN_LIMIT,
    select: { ...JOB_CARD_SELECT, description: true, requirements: true },
  });
  return jobs
    .map(({ description, requirements, ...job }) => ({ job, match: scoreMatch(me, { ...job, description, requirements }) }))
    .filter((item) => item.match.relevant)
    // Array.sort is stable, so equal scores keep the newest job first.
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, limit)
    .map(({ job, match }) => ({ job, matchedSkills: match.matchedSkills }));
}

/**
 * Searchable candidates ranked against one of the employer's own jobs. Part of candidate
 * search, so the same plan and the same privacy rules apply: only opted-in profiles and
 * only the public fields. People who already applied to the job are left out.
 */
export async function getRecommendedCandidates(actor: Actor | null, jobId: string, limit = 12, now = new Date()) {
  if (!actor || actor.userType !== "EMPLOYER") fail("Employer access is required.");
  if (!(await canSearchCandidates(prisma, actor.id, now))) fail("Candidate recommendations are part of Employer Growth.");
  const job = await prisma.job.findFirst({
    where: { id: jobId, employerId: actor.id, status: { not: "ARCHIVED" } },
    select: { id: true, title: true, description: true, requirements: true, category: true, city: true, workplaceType: true },
  });
  if (!job) fail("Job not found.");
  const candidates = await prisma.candidateProfile.findMany({
    where: { AND: [SEARCHABLE_CANDIDATE_WHERE, { user: { applications: { none: { jobId: job.id } } } }] },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: CANDIDATE_SCAN_LIMIT,
    select: PUBLIC_CANDIDATE_SELECT,
  });
  const items = candidates
    .map((candidate) => ({ candidate, match: scoreMatch({ skills: candidate.skills, headline: candidate.headline, city: candidate.user.city }, job) }))
    .filter((item) => item.match.relevant)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, limit)
    .map(({ candidate, match }) => ({ candidate, matchedSkills: match.matchedSkills }));
  return { job: { id: job.id, title: job.title }, items };
}
