import type { ApplicationStatus, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { canUseAdvancedReview } from "../entitlements";
import { fail } from "../errors";
import { notifyApplicationStatus } from "../notifications";
import { addDays } from "../time";
import { OPEN_APPLICATION_STATUSES, cancelOpenInterviews } from "./applications";
import type { Actor } from "./jobs";

/**
 * The employer's private tools for working through applicants: notes, a star rating,
 * bulk status changes and the filters of the applications page. Everything here is
 * scoped to `employerId = actor.id`; nothing in this file is ever shown to a candidate.
 */
export const NOTE_MAX_LENGTH = 2000;
export const NOTES_PER_APPLICATION = 50;
export const BULK_LIMIT = 50;
/** "Hired" is final and personal, so it is only ever set one applicant at a time. */
export const BULK_STATUSES: ApplicationStatus[] = ["REVIEWING", "SHORTLISTED", "REJECTED"];

function requireEmployer(actor: Actor | null): asserts actor is Actor {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "EMPLOYER") fail("Only employers can review applications.");
}

async function ownApplication(actor: Actor, applicationId: string) {
  const application = await prisma.jobApplication.findFirst({
    where: { id: applicationId, employerId: actor.id },
    select: { id: true, jobId: true },
  });
  if (!application) fail("Application not found.");
  return application;
}

export async function addApplicationNote(actor: Actor | null, input: { applicationId: string; body: string }) {
  requireEmployer(actor);
  const body = input.body.trim();
  if (!body) fail("Write a note before saving.");
  if (body.length > NOTE_MAX_LENGTH) fail(`A note must be ${NOTE_MAX_LENGTH.toLocaleString("en")} characters or fewer.`);
  const application = await ownApplication(actor, input.applicationId);
  if ((await prisma.applicationNote.count({ where: { applicationId: application.id } })) >= NOTES_PER_APPLICATION) {
    fail(`An application can have at most ${NOTES_PER_APPLICATION} notes. Delete one to add another.`);
  }
  await prisma.applicationNote.create({ data: { applicationId: application.id, authorId: actor.id, body } });
  return { jobId: application.jobId };
}

export async function deleteApplicationNote(actor: Actor | null, input: { noteId: string }) {
  requireEmployer(actor);
  const deleted = await prisma.applicationNote.deleteMany({
    where: { id: input.noteId, authorId: actor.id, application: { employerId: actor.id } },
  });
  if (!deleted.count) fail("Note not found.");
}

/** Sets the 1–5 star rating, or clears it with null. */
export async function setApplicationRating(actor: Actor | null, input: { applicationId: string; rating: number | null }) {
  requireEmployer(actor);
  const { rating } = input;
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) fail("Choose a rating from 1 to 5.");
  // Raw SQL so `updatedAt` is left alone: candidates are shown it as "status updated",
  // and a private rating must not look like activity on their application.
  const updated = await prisma.$executeRaw`
    UPDATE "JobApplication" SET "employerRating" = ${rating}
    WHERE "id" = ${input.applicationId} AND "employerId" = ${actor.id}`;
  if (!updated) fail("Application not found.");
}

/**
 * Moves several applications to one status. Applications that are already finalised,
 * already in that status, or not the employer's are skipped and counted, never changed.
 * Each candidate whose status changed gets the same email as for a single update.
 */
export async function bulkUpdateApplicationStatus(
  actor: Actor | null,
  input: { applicationIds: string[]; status: string },
  now = new Date(),
) {
  requireEmployer(actor);
  if (!(await canUseAdvancedReview(prisma, actor.id, now))) fail("Bulk updates are part of Employer Growth. Upgrade to update several applicants at once.");
  const status = BULK_STATUSES.find((value) => value === input.status);
  if (!status) fail("Choose a status to apply to the selected applicants.");
  const ids = [...new Set(input.applicationIds.filter(Boolean))];
  if (!ids.length) fail("Select at least one applicant.");
  if (ids.length > BULK_LIMIT) fail(`You can update up to ${BULK_LIMIT} applicants at a time.`);

  let updated = 0;
  for (const id of ids) {
    // One guarded write per application, so we know exactly which ones changed and whom to email.
    const result = await prisma.jobApplication.updateMany({
      where: { id, employerId: actor.id, status: { in: OPEN_APPLICATION_STATUSES, not: status } },
      data: { status },
    });
    if (!result.count) continue;
    updated += 1;
    if (status === "REJECTED") await cancelOpenInterviews(id, "EMPLOYER", "The application was closed.");
    await notifyApplicationStatus(id);
  }
  return { updated, skipped: ids.length - updated };
}

export const APPLIED_WITHIN_DAYS = [7, 30] as const;
export const APPLICANT_SORTS = ["newest", "oldest", "rating", "experience"] as const;
export const SCREENING_FILTERS = ["FLAGGED", "PASSED", "SCREENED_OUT"] as const;
const STATUSES: ApplicationStatus[] = ["SUBMITTED", "REVIEWING", "SHORTLISTED", "HIRED", "REJECTED", "WITHDRAWN"];

export type ApplicantSearch = {
  status: ApplicationStatus | "";
  jobId: string;
  appliedWithinDays: (typeof APPLIED_WITHIN_DAYS)[number] | null;
  sort: (typeof APPLICANT_SORTS)[number];
  // The filters below, and the rating and experience sorts, need Employer Growth.
  minExperience: number | null;
  skill: string;
  screening: (typeof SCREENING_FILTERS)[number] | "";
  minRating: number | null;
  /** A screening question of the selected job and the answer to match. */
  questionId: string;
  answer: string;
};

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string) {
  const value = params[key];
  return typeof value === "string" ? value.trim() : "";
}

function wholeNumber(raw: string, min: number, max: number) {
  const value = Number(raw);
  return raw && Number.isInteger(value) && value >= min ? Math.min(max, value) : null;
}

/**
 * Reads the applications page's query string. Unknown values are ignored, and without
 * `advanced` (Employer Growth) the advanced filters and sorts are dropped here, on the
 * server, so typing them into the address bar does nothing.
 */
export function parseApplicantSearch(params: Params, options: { advanced: boolean }): ApplicantSearch {
  const sort = APPLICANT_SORTS.find((value) => value === one(params, "sort")) ?? "newest";
  const [questionId, ...answerParts] = one(params, "answer").split(":");
  const answer = answerParts.join(":");
  const search: ApplicantSearch = {
    status: STATUSES.find((value) => value === one(params, "status")) ?? "",
    jobId: one(params, "job"),
    appliedWithinDays: APPLIED_WITHIN_DAYS.find((value) => String(value) === one(params, "applied")) ?? null,
    sort: sort === "oldest" ? "oldest" : "newest",
    minExperience: null,
    skill: "",
    screening: "",
    minRating: null,
    questionId: "",
    answer: "",
  };
  if (!options.advanced) return search;
  return {
    ...search,
    sort,
    minExperience: wholeNumber(one(params, "exp"), 1, 60),
    skill: one(params, "skill").slice(0, 40),
    screening: SCREENING_FILTERS.find((value) => value === one(params, "screening")) ?? "",
    minRating: wholeNumber(one(params, "rating"), 1, 5),
    // An answer filter only makes sense within one job.
    questionId: search.jobId && answer ? questionId : "",
    answer: search.jobId && questionId ? answer : "",
  };
}

/** The search as query-string values, for links that keep the current filters. */
export function applicantSearchParams(search: ApplicantSearch): Record<string, string> {
  const params: Record<string, string> = {
    status: search.status,
    job: search.jobId,
    applied: search.appliedWithinDays ? String(search.appliedWithinDays) : "",
    sort: search.sort === "newest" ? "" : search.sort,
    exp: search.minExperience ? String(search.minExperience) : "",
    skill: search.skill,
    screening: search.screening,
    rating: search.minRating ? String(search.minRating) : "",
    answer: search.questionId && search.answer ? `${search.questionId}:${search.answer}` : "",
  };
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value));
}

/** The employer's applications narrowed by every filter given. Always scoped to the employer. */
export function applicantSearchWhere(employerId: string, search: ApplicantSearch, now = new Date()): Prisma.JobApplicationWhereInput {
  const filters: Prisma.JobApplicationWhereInput[] = [{ employerId }];
  if (search.status) filters.push({ status: search.status });
  if (search.jobId) filters.push({ jobId: search.jobId });
  if (search.appliedWithinDays) filters.push({ createdAt: { gte: addDays(now, -search.appliedWithinDays) } });
  if (search.minExperience !== null) filters.push({ candidate: { candidateProfile: { experienceYears: { gte: search.minExperience } } } });
  if (search.skill) filters.push({ candidate: { candidateProfile: { skillsNormalized: { has: search.skill.toLowerCase() } } } });
  if (search.minRating !== null) filters.push({ employerRating: { gte: search.minRating } });
  if (search.screening === "SCREENED_OUT") filters.push({ status: "REJECTED", autoRejectedAt: { not: null } });
  else if (search.screening) filters.push({ screeningResult: search.screening });
  if (search.questionId && search.answer) {
    filters.push({ answers: { some: { questionId: search.questionId, choices: { has: search.answer } } } });
  }
  return { AND: filters };
}

export function applicantOrderBy(sort: ApplicantSearch["sort"]): Prisma.JobApplicationOrderByWithRelationInput[] {
  const newest: Prisma.JobApplicationOrderByWithRelationInput[] = [{ createdAt: "desc" }, { id: "asc" }];
  if (sort === "oldest") return [{ createdAt: "asc" }, { id: "asc" }];
  if (sort === "rating") return [{ employerRating: { sort: "desc", nulls: "last" } }, ...newest];
  if (sort === "experience") return [{ candidate: { candidateProfile: { experienceYears: { sort: "desc", nulls: "last" } } } }, ...newest];
  return newest;
}

/** How many applications are in each status, for the pipeline tabs. Ignores the status filter itself. */
export async function applicantStatusCounts(employerId: string, search: ApplicantSearch, now = new Date()) {
  const groups = await prisma.jobApplication.groupBy({
    by: ["status"],
    where: applicantSearchWhere(employerId, { ...search, status: "" }, now),
    _count: { _all: true },
  });
  const counts: Record<string, number> = {};
  let total = 0;
  for (const group of groups) {
    counts[group.status] = group._count._all;
    total += group._count._all;
  }
  return { counts, total };
}
