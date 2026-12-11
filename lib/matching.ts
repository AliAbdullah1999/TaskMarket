/**
 * Pure matching rules shared by job recommendations, candidate recommendations and the
 * "matches your skills" hints. No database access, so every rule is unit-testable.
 *
 * Matching is by whole words: the skill "Java" matches "Java developer" but not
 * "JavaScript". Symbols that are part of skill names (C++, C#, .NET, Node.js) are kept.
 */

const WORD_SPLIT = /[^a-z0-9+#.]+/;
const TRAILING_DOTS = /[.]+$/;

function words(text: string) {
  return text
    .toLowerCase()
    .split(WORD_SPLIT)
    .map((word) => word.replace(TRAILING_DOTS, ""))
    .filter(Boolean);
}

/** Text prepared once so many skills can be tested against it. */
export function searchableText(...parts: (string | null | undefined)[]) {
  return ` ${words(parts.filter(Boolean).join(" ")).join(" ")} `;
}

/** The skills (original spelling, no duplicates) that appear as whole words in the prepared text. */
export function matchSkills(skills: readonly string[], prepared: string) {
  const seen = new Set<string>();
  const matched: string[] = [];
  for (const skill of skills) {
    const needle = words(skill).join(" ");
    if (!needle || seen.has(needle)) continue;
    seen.add(needle);
    if (prepared.includes(` ${needle} `)) matched.push(skill);
  }
  return matched;
}

/** Words too common in headlines and titles to say anything about fit. */
const STOP_WORDS = new Set([
  "and", "the", "for", "with", "senior", "junior", "lead", "head", "chief", "officer", "executive", "manager", "assistant",
  "associate", "intern", "trainee", "specialist", "experienced", "professional", "fresh", "graduate", "years", "year", "experience",
]);

/** True when the headline and the title share a meaningful word, e.g. "React developer" and "Frontend Developer". */
export function titlesOverlap(headline: string | null | undefined, title: string) {
  if (!headline) return false;
  const titleWords = new Set(words(title).filter((word) => word.length > 2 && !STOP_WORDS.has(word)));
  return words(headline).some((word) => titleWords.has(word));
}

export const MATCH_WEIGHTS = { skill: 10, maxSkills: 5, title: 6, category: 4, location: 3 } as const;

export type MatchInput = {
  skills: readonly string[];
  headline?: string | null;
  city?: string | null;
  /** Categories the candidate applied in before. Empty when scoring a candidate for a job. */
  pastCategories?: readonly string[];
};

export type MatchJob = {
  title: string;
  description: string;
  requirements?: string | null;
  category: string;
  city: string;
  workplaceType: string;
};

export type MatchResult = { score: number; relevant: boolean; matchedSkills: string[] };

/**
 * How well a candidate and a job fit. `relevant` is false when nothing about the work
 * itself matches (skills, title or category): being in the same city is not a reason
 * to recommend a job on its own.
 */
export function scoreMatch(candidate: MatchInput, job: MatchJob): MatchResult {
  const matchedSkills = matchSkills(candidate.skills, searchableText(job.title, job.description, job.requirements));
  let score = Math.min(matchedSkills.length, MATCH_WEIGHTS.maxSkills) * MATCH_WEIGHTS.skill;
  if (titlesOverlap(candidate.headline, job.title)) score += MATCH_WEIGHTS.title;
  if (candidate.pastCategories?.includes(job.category)) score += MATCH_WEIGHTS.category;
  const relevant = score > 0;
  if (job.workplaceType === "REMOTE" || (candidate.city && candidate.city === job.city)) score += MATCH_WEIGHTS.location;
  return { score, relevant, matchedSkills };
}
