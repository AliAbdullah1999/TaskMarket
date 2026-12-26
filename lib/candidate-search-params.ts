import { AVAILABILITY_OPTIONS, CITIES, EDUCATION_LEVELS, EMPLOYMENT_TYPES, LANGUAGES, availabilityLabels, educationLabels } from "./constants";

/**
 * The worker search as it travels in a URL. The search page reads its address with
 * these helpers and saved searches store the same string, so re-running a saved search
 * is opening the page with it. No database access here.
 */
export const SEARCH_PARAM_KEYS = [
  "q", "skill", "exclude", "type", "city", "workCity", "experience", "maxExperience", "verified", "availability", "active",
  "wageMin", "wageMax", "salaryMin", "salaryMax", "employment", "education", "certified", "language", "relocate", "completeness", "sort",
] as const;
export type SearchParamKey = (typeof SEARCH_PARAM_KEYS)[number];
export type SearchParams = Record<SearchParamKey, string>;

const VERIFIED = ["IDENTITY", "MOBILE", "SKILL", "EXPERIENCE"] as const;
const SORTS = ["recent", "match", "experience", "relevance", "availability", "fresh"];
const ACTIVE_DAYS = ["7", "30", "90"];
const COMPLETENESS = ["50", "70", "90"];

function positiveInt(value: string, max: number) {
  const number = Number(value.replace(/,/g, ""));
  return Number.isInteger(number) && number > 0 && number <= max ? String(number) : "";
}

const oneOf = (value: string, allowed: readonly string[]) => (allowed.includes(value) ? value : "");
const list = (value: string, allowed: readonly string[]) => allowed.filter((item) => value.split(",").map((part) => part.trim()).includes(item)).join(",");

/** Cleans raw query values: unknown keys are dropped and every value is checked against what the search accepts. */
export function normalizeSearchParams(raw: Record<string, string | string[] | undefined> | URLSearchParams): SearchParams {
  const get = (key: string) => {
    const value = raw instanceof URLSearchParams ? raw.getAll(key) : raw[key];
    return (Array.isArray(value) ? value.join(",") : value ?? "").trim();
  };
  return {
    q: get("q").slice(0, 100),
    skill: get("skill").slice(0, 200),
    exclude: get("exclude").slice(0, 100),
    type: oneOf(get("type"), ["DAILY_WAGE", "SALARIED"]),
    city: list(get("city"), CITIES),
    workCity: oneOf(get("workCity"), CITIES),
    experience: positiveInt(get("experience"), 60),
    maxExperience: positiveInt(get("maxExperience"), 60),
    verified: list(get("verified").toUpperCase(), VERIFIED),
    availability: oneOf(get("availability"), ["SOON", ...AVAILABILITY_OPTIONS]),
    active: oneOf(get("active"), ACTIVE_DAYS),
    wageMin: positiveInt(get("wageMin"), 1_000_000),
    wageMax: positiveInt(get("wageMax"), 1_000_000),
    salaryMin: positiveInt(get("salaryMin"), 5_000_000),
    salaryMax: positiveInt(get("salaryMax"), 5_000_000),
    employment: oneOf(get("employment"), EMPLOYMENT_TYPES),
    education: oneOf(get("education"), EDUCATION_LEVELS.slice(1)),
    certified: get("certified") === "1" ? "1" : "",
    language: oneOf(get("language"), LANGUAGES),
    relocate: get("relocate") === "1" ? "1" : "",
    completeness: oneOf(get("completeness"), COMPLETENESS),
    sort: oneOf(get("sort"), SORTS),
  };
}

const number = (value: string) => (value ? Number(value) : null);

/** The arguments for searchCandidates. The plan's worker categories are added by the caller, never read from the URL. */
export function toCandidateSearch(params: SearchParams) {
  return {
    q: params.q,
    skill: params.skill,
    exclude: params.exclude,
    workType: params.type,
    city: params.city,
    workCity: params.workCity,
    minExperience: number(params.experience),
    maxExperience: number(params.maxExperience),
    verified: params.verified ? params.verified.split(",") : [],
    availability: params.availability,
    activeWithinDays: number(params.active),
    wageMin: number(params.wageMin),
    wageMax: number(params.wageMax),
    salaryMin: number(params.salaryMin),
    salaryMax: number(params.salaryMax),
    employmentType: params.employment,
    education: params.education,
    certified: params.certified === "1",
    language: params.language,
    relocate: params.relocate === "1",
    minCompleteness: number(params.completeness),
    sort: params.sort,
  };
}

/** A stable query string holding only the filters that are set. `sort` is kept; the page number never is. */
export function searchQueryString(params: SearchParams, without?: SearchParamKey) {
  // A pay range is one filter with two ends, so removing it clears both.
  const pairs: Partial<Record<SearchParamKey, SearchParamKey>> = { wageMin: "wageMax", wageMax: "wageMin", salaryMin: "salaryMax", salaryMax: "salaryMin" };
  const skip = without ? [without, pairs[without]] : [];
  const query = new URLSearchParams();
  for (const key of SEARCH_PARAM_KEYS) if (params[key] && !skip.includes(key)) query.set(key, params[key]);
  return query.toString();
}

const rupees = (value: string) => `PKR ${Number(value).toLocaleString("en-PK")}`;
const between = (min: string, max: string, unit: string) => (min && max ? `${rupees(min)}–${Number(max).toLocaleString("en-PK")} ${unit}` : min ? `From ${rupees(min)} ${unit}` : `Up to ${rupees(max)} ${unit}`);
const verifiedLabels: Record<string, string> = { IDENTITY: "Identity checked", MOBILE: "Mobile checked", SKILL: "Skill checked", EXPERIENCE: "Experience checked" };
const employmentNames: Record<string, string> = { FULL_TIME: "Full-time", PART_TIME: "Part-time", CONTRACT: "Contract", INTERNSHIP: "Internship", TEMPORARY: "Temporary" };

/** One label per applied filter, with the key that removes it. Sort is not a filter. */
export function describeSearch(params: SearchParams): { key: SearchParamKey; label: string }[] {
  const chips: ({ key: SearchParamKey; label: string } | null)[] = [
    params.q ? { key: "q", label: `“${params.q}”` } : null,
    params.skill ? { key: "skill", label: `Skills: ${params.skill}` } : null,
    params.exclude ? { key: "exclude", label: `Without: ${params.exclude}` } : null,
    params.type ? { key: "type", label: params.type === "SALARIED" ? "Salaried worker" : "Daily-wage worker" } : null,
    params.city ? { key: "city", label: params.city.split(",").join(", ") } : null,
    params.workCity ? { key: "workCity", label: `Can work in ${params.workCity}` } : null,
    params.experience ? { key: "experience", label: `${params.experience}+ years` } : null,
    params.maxExperience ? { key: "maxExperience", label: `Up to ${params.maxExperience} years` } : null,
    params.verified ? { key: "verified", label: params.verified.split(",").map((kind) => verifiedLabels[kind]).join(", ") } : null,
    params.availability ? { key: "availability", label: params.availability === "SOON" ? "Available within a week" : availabilityLabels[params.availability as keyof typeof availabilityLabels] } : null,
    params.active ? { key: "active", label: `Active in the last ${params.active} days` } : null,
    params.wageMin || params.wageMax ? { key: params.wageMin ? "wageMin" : "wageMax", label: between(params.wageMin, params.wageMax, "a day") } : null,
    params.salaryMin || params.salaryMax ? { key: params.salaryMin ? "salaryMin" : "salaryMax", label: between(params.salaryMin, params.salaryMax, "a month") } : null,
    params.employment ? { key: "employment", label: employmentNames[params.employment] } : null,
    params.education ? { key: "education", label: `${educationLabels[params.education as keyof typeof educationLabels]} or higher` } : null,
    params.certified ? { key: "certified", label: "Lists certificates" } : null,
    params.language ? { key: "language", label: `Speaks ${params.language}` } : null,
    params.relocate ? { key: "relocate", label: "Willing to relocate" } : null,
    params.completeness ? { key: "completeness", label: `Profile ${params.completeness}%+ complete` } : null,
  ];
  return chips.filter((chip): chip is { key: SearchParamKey; label: string } => chip !== null);
}
