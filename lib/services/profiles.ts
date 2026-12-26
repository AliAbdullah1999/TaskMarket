import type { EducationLevel, EmploymentStatus, EmploymentType, Prisma } from "@prisma/client";
import { CITIES, EDUCATION_LEVELS, EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, LANGUAGES, SHIFTS } from "../constants";
import { prisma } from "../db";
import { fail } from "../errors";
import { assertSingleLine } from "../text";
import { refreshCompleteness, staleCutoff } from "./freshness";
import type { Actor } from "./jobs";
import { expireEmployerVerification } from "./verification";

export function parseSkills(raw: string) {
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const part of raw.split(",")) {
    const skill = part.trim().replace(/\s+/g, " ");
    if (!skill || seen.has(skill.toLowerCase())) continue;
    seen.add(skill.toLowerCase());
    skills.push(skill);
  }
  return skills;
}

export function normalizeSkills(skills: string[]) {
  return skills.map((skill) => skill.toLowerCase());
}

/**
 * The parts of a worker profile added after the first version: work preferences, expected
 * pay, education, languages and certificates. Left out of a save, they are not changed.
 */
export type CandidateDetailsInput = {
  preferredHours: string;
  preferredShifts: string[];
  preferredCities: string[];
  maxTravelKm: number | null;
  willingToRelocate: boolean;
  /** Daily-wage workers. Ignored (and cleared) for salaried workers. */
  expectedDailyWage: number | null;
  expectedHourlyRate: number | null;
  minimumTaskCharge: number | null;
  /** Salaried workers. Ignored (and cleared) for daily-wage workers. */
  expectedMonthlySalary: number | null;
  employmentStatus: string;
  noticePeriodDays: number | null;
  preferredEmploymentType: string;
  education: string;
  languages: string[];
  /** Comma-separated names of certificates. */
  certifications: string;
};

export type CandidateProfileInput = {
  headline: string;
  summary: string;
  skills: string;
  experienceYears: number | null;
  isPublic: boolean;
  /** "DAILY_WAGE" or "SALARIED". Left out, the category is not changed. */
  workType?: string;
  details?: CandidateDetailsInput;
};

export const MAX_PREFERRED_CITIES = 5;
export const MAX_CERTIFICATIONS = 10;

function amount(value: number | null, label: string, min: number, max: number) {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < min || value > max) fail(`${label} must be a whole number between ${min.toLocaleString("en-PK")} and ${max.toLocaleString("en-PK")}.`);
  return value;
}

function pick<T extends string>(value: string, allowed: readonly T[], label: string): T | null {
  if (!value) return null;
  const found = allowed.find((item) => item === value);
  if (!found) fail(`Choose a valid ${label}.`);
  return found;
}

function subset<T extends string>(values: string[], allowed: readonly T[]) {
  return allowed.filter((item) => values.includes(item));
}

function detailsData(details: CandidateDetailsInput, workType: "DAILY_WAGE" | "SALARIED") {
  const preferredHours = details.preferredHours.trim();
  if (preferredHours.length > 80) fail("Preferred working hours must be 80 characters or fewer.");
  assertSingleLine(preferredHours, "Preferred working hours");
  const preferredCities = subset(details.preferredCities, CITIES);
  if (preferredCities.length > MAX_PREFERRED_CITIES) fail(`Choose up to ${MAX_PREFERRED_CITIES} preferred work locations.`);
  const certifications = parseSkills(details.certifications);
  if (certifications.length > MAX_CERTIFICATIONS || certifications.some((item) => item.length > 80)) fail(`List up to ${MAX_CERTIFICATIONS} certificates, each 80 characters or fewer.`);
  for (const item of certifications) assertSingleLine(item, "Each certificate");
  const daily = workType === "DAILY_WAGE";
  return {
    preferredHours: preferredHours || null,
    preferredShifts: subset(details.preferredShifts, SHIFTS),
    preferredCities,
    maxTravelKm: amount(details.maxTravelKm, "Maximum travel distance", 0, 500),
    willingToRelocate: details.willingToRelocate,
    // The two pay models are never mixed: only the fields of the worker's own category are kept.
    expectedDailyWage: daily ? amount(details.expectedDailyWage, "Expected daily wage", 100, 1_000_000) : null,
    expectedHourlyRate: daily ? amount(details.expectedHourlyRate, "Expected hourly rate", 50, 100_000) : null,
    minimumTaskCharge: daily ? amount(details.minimumTaskCharge, "Minimum task charge", 50, 1_000_000) : null,
    expectedMonthlySalary: daily ? null : amount(details.expectedMonthlySalary, "Expected monthly salary", 5_000, 5_000_000),
    employmentStatus: daily ? null : (pick(details.employmentStatus, EMPLOYMENT_STATUSES, "employment status") as EmploymentStatus | null),
    noticePeriodDays: daily ? null : amount(details.noticePeriodDays, "Notice period", 0, 180),
    preferredEmploymentType: daily ? null : (pick(details.preferredEmploymentType, EMPLOYMENT_TYPES, "employment type") as EmploymentType | null),
    education: pick(details.education, EDUCATION_LEVELS, "education level") as EducationLevel | null,
    languages: subset(details.languages, LANGUAGES),
    certifications,
  } satisfies Prisma.CandidateProfileUpdateInput;
}

/** Saves the signed-in candidate's own profile. The profile owner always comes from the session. */
export async function saveCandidateProfile(actor: Actor | null, input: CandidateProfileInput, now = new Date()) {
  if (actor?.userType !== "CANDIDATE") fail("Candidate access required.");
  const headline = input.headline.trim();
  const summary = input.summary.trim();
  const skills = parseSkills(input.skills);
  const { experienceYears, isPublic } = input;
  const workType: "DAILY_WAGE" | "SALARIED" | null | undefined = input.workType === undefined ? undefined : input.workType === "DAILY_WAGE" || input.workType === "SALARIED" ? input.workType : null;
  if (workType === null) fail("Choose the kind of work you are looking for: daily-wage or salaried.");
  if (headline.length > 120) fail("Headline must be 120 characters or fewer.");
  assertSingleLine(headline, "Headline");
  for (const skill of skills) assertSingleLine(skill, "Each skill");
  if (summary.length > 2000) fail("Summary must be 2,000 characters or fewer.");
  if (skills.length > 20 || skills.some((skill) => skill.length > 40)) fail("Add up to 20 skills, each 40 characters or fewer.");
  if (Number.isNaN(experienceYears) || (experienceYears !== null && (experienceYears < 0 || experienceYears > 60))) {
    fail("Experience must be a whole number between 0 and 60 years.");
  }
  const existing = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { workType: true, skillsNormalized: true, lastConfirmedAt: true } });
  const effectiveType = workType ?? existing?.workType ?? "DAILY_WAGE";
  const skillsNormalized = normalizeSkills(skills);
  const skillsChanged = !existing || existing.skillsNormalized.join("\u0000") !== skillsNormalized.join("\u0000");
  const wasStale = Boolean(existing && existing.lastConfirmedAt < staleCutoff(now));
  const data = {
    headline: headline || null,
    summary: summary || null,
    skills,
    skillsNormalized,
    experienceYears,
    isPublic,
    ...(workType ? { workType } : {}),
    ...(input.details ? detailsData(input.details, effectiveType) : {}),
    // Saving the profile is the strongest confirmation that it is current.
    lastConfirmedAt: now,
    reconfirmReminderSentAt: null,
    ...(skillsChanged ? { skillsUpdatedAt: now } : {}),
    ...(wasStale ? { reactivatedAt: now } : {}),
  };
  await prisma.candidateProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data });
  await refreshCompleteness(actor.id);
}

export const EMPLOYER_KINDS = ["INDIVIDUAL", "REGISTERED_BUSINESS"] as const;

export type EmployerProfileInput = { companyName: string; industry: string; website: string; description: string; /** Left out, the kind of employer is not changed. */ employerKind?: string };

/** Saves the signed-in employer's own company profile. */
export async function saveEmployerProfile(actor: Actor | null, input: EmployerProfileInput) {
  if (actor?.userType !== "EMPLOYER") fail("Employer access required.");
  const companyName = input.companyName.trim();
  const industry = input.industry.trim();
  const website = input.website.trim();
  const description = input.description.trim();
  if (companyName.length < 2 || companyName.length > 120) fail("Company name must be between 2 and 120 characters.");
  if (industry.length > 100) fail("Industry must be 100 characters or fewer.");
  assertSingleLine(companyName, "Company name");
  assertSingleLine(industry, "Industry");
  if (description.length > 2000) fail("Company description must be 2,000 characters or fewer.");
  if (website && (website.length > 200 || !/^https:\/\/[^\s/$.?#][^\s]*\.[^\s]+$/i.test(website))) {
    fail("Enter a valid https:// company website.");
  }
  const employerKind = input.employerKind === undefined ? undefined : EMPLOYER_KINDS.find((item) => item === input.employerKind);
  if (input.employerKind !== undefined && !employerKind) fail("Choose whether you hire as an individual or as a registered business.");
  const data = { companyName, industry: industry || null, website: website || null, description: description || null, ...(employerKind ? { employerKind } : {}) };
  await prisma.$transaction(async (tx) => {
    const before = await tx.employerProfile.findUnique({ where: { userId: actor.id }, select: { companyName: true, employerKind: true, verified: true } });
    await tx.employerProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data });
    await tx.user.update({ where: { id: actor.id }, data: { businessName: companyName } });
    // The check was of the old name (or of the other kind of employer), so it no longer stands.
    const renamed = before && before.companyName.trim().toLowerCase() !== companyName.toLowerCase();
    const kindChanged = before && employerKind && before.employerKind !== employerKind;
    if (before?.verified && (renamed || kindChanged)) await expireEmployerVerification(tx, actor.id);
  });
}
