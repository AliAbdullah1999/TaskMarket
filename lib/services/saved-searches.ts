import { createHmac, timingSafeEqual } from "node:crypto";
import type { NotifyFrequency, Prisma } from "@prisma/client";
import { describeSearch, normalizeSearchParams, searchQueryString, toCandidateSearch } from "../candidate-search-params";
import { prisma } from "../db";
import { getEmployerAccess } from "../entitlements";
import { fail } from "../errors";
import { notifySavedSearchMatches } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { redactContact } from "../redact";
import { secretKey } from "../secrets";
import { assertSingleLine } from "../text";
import { effectiveAvailability } from "./availability";
import { buildCandidateWhere, workerRef } from "./candidates";
import { createNotification } from "./inbox";
import type { Actor } from "./jobs";
import { AVAILABLE_SOON } from "../constants";

/**
 * Saved searches. An employer keeps a search and chooses how often to hear about it:
 * at once, in a daily or weekly digest, or never. A worker is announced for a search
 * when they first match it, and again only if something relevant changed since the
 * employer was last told: their skills, their availability, or a stale profile being
 * confirmed again. An unchanged profile is never announced twice.
 *
 * Announcements carry what the search itself shows (worker reference, headline, city),
 * never a name or contact detail, and go only to employers who could run the search
 * themselves right now: active account, confirmed email, active plan, and only workers
 * in the categories that plan covers.
 */
export const NOTIFY_FREQUENCIES = ["IMMEDIATE", "DAILY", "WEEKLY", "OFF"] as const;
export const frequencyLabels: Record<NotifyFrequency, string> = { IMMEDIATE: "As soon as a worker matches", DAILY: "Daily digest", WEEKLY: "Weekly digest", OFF: "No notifications" };
export const MAX_SAVED_SEARCHES = 20;
export const SEARCH_NAME_MAX = 60;
/** Workers listed in one announcement. More matches are counted and reached through the link. */
export const MATCHES_PER_NOTICE = 10;
const SCAN_LIMIT = 200;
const HOUR = 60 * 60 * 1000;

function requireEmployer(actor: Actor | null): asserts actor is Actor {
  if (actor?.userType !== "EMPLOYER") fail("Employer access required.");
}

function cleanName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > SEARCH_NAME_MAX) fail(`Give the search a name between 2 and ${SEARCH_NAME_MAX} characters.`);
  assertSingleLine(name, "Search name");
  return name;
}

/** The stored form of a search: only known filters, each checked, in a fixed order. */
export function cleanSearchQuery(raw: string) {
  return searchQueryString(normalizeSearchParams(new URLSearchParams(raw.replace(/^\?/, ""))));
}

function parseFrequency(value: string): NotifyFrequency {
  const frequency = NOTIFY_FREQUENCIES.find((item) => item === value);
  if (!frequency) fail("Choose how often you want to be notified.");
  return frequency;
}

export type SavedSearchInput = { name: string; query: string; frequency: string; emailEnabled: boolean };

export async function createSavedSearch(actor: Actor | null, input: SavedSearchInput, now = new Date()) {
  requireEmployer(actor);
  const name = cleanName(input.name);
  const frequency = parseFrequency(input.frequency);
  const query = cleanSearchQuery(input.query);
  if (!describeSearch(normalizeSearchParams(new URLSearchParams(query))).length) fail("Add at least one filter to the search before saving it.");
  await enforceRateLimit(rateLimitKey("saved-change", actor.id), RATE_LIMITS.savedChange, now);
  if ((await prisma.savedSearch.count({ where: { employerId: actor.id } })) >= MAX_SAVED_SEARCHES) fail(`You can keep up to ${MAX_SAVED_SEARCHES} saved searches. Delete one to save another.`);
  // Workers who match today are not news: only what happens after this moment is announced.
  return prisma.savedSearch.create({ data: { employerId: actor.id, name, query, frequency, emailEnabled: input.emailEnabled, lastNotifiedAt: now }, select: { id: true, name: true, query: true } });
}

export async function updateSavedSearch(actor: Actor | null, input: { searchId: string; name: string; frequency: string; emailEnabled: boolean; /** Left out, the filters are not changed. */ query?: string }) {
  requireEmployer(actor);
  const data: Prisma.SavedSearchUpdateManyMutationInput = { name: cleanName(input.name), frequency: parseFrequency(input.frequency), emailEnabled: input.emailEnabled };
  if (input.query !== undefined) {
    data.query = cleanSearchQuery(input.query);
    if (!describeSearch(normalizeSearchParams(new URLSearchParams(data.query as string))).length) fail("Add at least one filter to the search before saving it.");
  }
  const updated = await prisma.savedSearch.updateMany({ where: { id: input.searchId, employerId: actor.id }, data });
  if (!updated.count) fail("Saved search not found.");
  // Changed filters make a different search: what it has already announced no longer applies.
  if (input.query !== undefined) await prisma.savedSearchMatch.deleteMany({ where: { savedSearchId: input.searchId } });
}

export async function deleteSavedSearch(actor: Actor | null, searchId: string) {
  requireEmployer(actor);
  const removed = await prisma.savedSearch.deleteMany({ where: { id: searchId, employerId: actor.id } });
  if (!removed.count) fail("Saved search not found.");
}

export async function listSavedSearches(actor: Actor | null) {
  requireEmployer(actor);
  const rows = await prisma.savedSearch.findMany({ where: { employerId: actor.id }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, name: true, query: true, frequency: true, emailEnabled: true, lastNotifiedAt: true, createdAt: true } });
  return rows.map((row) => ({ ...row, filters: describeSearch(normalizeSearchParams(new URLSearchParams(row.query))).map((chip) => chip.label) }));
}

function signUnsubscribe(searchId: string) {
  return createHmac("sha256", secretKey("SESSION_SECRET")).update(`saved-search-email-off:${searchId}`).digest("base64url");
}

/** The token in the "stop these emails" link. It can do one thing: turn off email for that one saved search. */
export function savedSearchUnsubscribeToken(searchId: string) {
  return `${searchId}.${signUnsubscribe(searchId)}`;
}

function readUnsubscribeToken(token: string) {
  const [searchId, signature] = token.split(".");
  if (!searchId || !signature) return null;
  const expected = Buffer.from(signUnsubscribe(searchId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? searchId : null;
}

/** The name of the search a link would silence; null when the link is not genuine. No side effects. */
export async function getSavedSearchUnsubscribeState(token: string) {
  const searchId = readUnsubscribeToken(token);
  if (!searchId) return null;
  return prisma.savedSearch.findUnique({ where: { id: searchId }, select: { name: true, emailEnabled: true } });
}

export async function unsubscribeSavedSearch(token: string) {
  const searchId = readUnsubscribeToken(token);
  if (!searchId) fail("This link is not valid. Sign in and change the search from your saved searches.");
  await prisma.savedSearch.updateMany({ where: { id: searchId }, data: { emailEnabled: false } });
}

const SEARCH_ROW = { id: true, employerId: true, name: true, query: true, frequency: true, emailEnabled: true, lastNotifiedAt: true, createdAt: true } as const;
type SearchRow = Prisma.SavedSearchGetPayload<{ select: typeof SEARCH_ROW }>;

const MATCH_SELECT = {
  id: true, headline: true, createdAt: true, updatedAt: true, skillsUpdatedAt: true, availabilityUpdatedAt: true, reactivatedAt: true,
  availability: true, availableFrom: true, availabilityExpiresAt: true, user: { select: { city: true } },
} satisfies Prisma.CandidateProfileSelect;

/**
 * Finds what one saved search has to announce and announces it. With `onlyProfileId`
 * the check is limited to that profile (used straight after a worker changes theirs).
 * Returns the number of workers announced.
 */
async function processSavedSearch(search: SearchRow, now: Date, onlyProfileId?: string) {
  const employer = await prisma.user.findUnique({ where: { id: search.employerId }, select: { status: true, userType: true, emailVerifiedAt: true } });
  if (!employer || employer.status !== "ACTIVE" || employer.userType !== "EMPLOYER" || !employer.emailVerifiedAt) return 0;
  const access = await getEmployerAccess(prisma, search.employerId, now);
  if (!access) return 0;

  const since = search.lastNotifiedAt ?? search.createdAt;
  const params = normalizeSearchParams(new URLSearchParams(search.query));
  const { where } = buildCandidateWhere({ ...toCandidateSearch(params), allowedWorkTypes: access.workTypes }, now);
  const changed: Prisma.CandidateProfileWhereInput = { OR: [{ updatedAt: { gt: since } }, { createdAt: { gt: since } }, { availabilityUpdatedAt: { gt: since } }, { reactivatedAt: { gt: since } }] };
  const candidates = await prisma.candidateProfile.findMany({
    where: { AND: [where, onlyProfileId ? { id: onlyProfileId } : changed] },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: SCAN_LIMIT,
    select: MATCH_SELECT,
  });
  if (!candidates.length) return 0;

  const told = new Map((await prisma.savedSearchMatch.findMany({ where: { savedSearchId: search.id, profileId: { in: candidates.map((item) => item.id) } }, select: { profileId: true, notifiedAt: true } })).map((row) => [row.profileId, row.notifiedAt]));
  const matches: { profileId: string; headline: string | null; city: string | null; reason: string }[] = [];
  for (const profile of candidates) {
    const last = told.get(profile.id);
    let reason: string | null = null;
    if (!last) {
      // With a single profile there is no "changed since" filter, so a worker who already
      // matched before the search was saved must not be announced as new.
      const isNews = !onlyProfileId || [profile.createdAt, profile.updatedAt, profile.availabilityUpdatedAt, profile.reactivatedAt].some((date) => date && date > since);
      if (isNews) reason = "New match";
    } else if (profile.skillsUpdatedAt && profile.skillsUpdatedAt > last) reason = "Updated their skills";
    else if (profile.availabilityUpdatedAt && profile.availabilityUpdatedAt > last && AVAILABLE_SOON.some((state) => state === effectiveAvailability(profile, now))) reason = "Now available";
    else if (profile.reactivatedAt && profile.reactivatedAt > last) reason = "Confirmed their profile again";
    if (reason) matches.push({ profileId: profile.id, headline: profile.headline, city: profile.user.city, reason });
  }
  if (!matches.length) return 0;

  // Each profile is claimed in the match table before anything is sent, so two runs at
  // the same moment cannot both announce it.
  const claimed: typeof matches = [];
  for (const match of matches) {
    const previous = told.get(match.profileId);
    if (previous) {
      const updated = await prisma.savedSearchMatch.updateMany({ where: { savedSearchId: search.id, profileId: match.profileId, notifiedAt: previous }, data: { notifiedAt: now } });
      if (updated.count) claimed.push(match);
    } else {
      const created = await prisma.savedSearchMatch.createMany({ data: [{ savedSearchId: search.id, profileId: match.profileId, notifiedAt: now }], skipDuplicates: true });
      if (created.count) claimed.push(match);
    }
  }
  if (!claimed.length) return 0;

  const listed = claimed.slice(0, MATCHES_PER_NOTICE).map((match) => ({ ref: workerRef(match.profileId), profileId: match.profileId, headline: redactContact(match.headline) ?? "Worker profile", city: match.city, reason: match.reason }));
  const count = claimed.length;
  await createNotification(prisma, {
    userId: search.employerId,
    kind: "SAVED_SEARCH",
    title: count === 1 ? `1 worker for “${search.name}”` : `${count} workers for “${search.name}”`,
    body: listed.map((item) => `${item.reason}: ${item.headline}${item.city ? `, ${item.city}` : ""} (${item.ref})`).join("\n") + (count > listed.length ? `\nand ${count - listed.length} more` : ""),
    href: `/candidates?${search.query}`,
  });
  if (search.emailEnabled) await notifySavedSearchMatches({ employerId: search.employerId, searchName: search.name, query: search.query, total: count, workers: listed, unsubscribeToken: savedSearchUnsubscribeToken(search.id) });
  return count;
}

function isDue(search: SearchRow, now: Date) {
  if (search.frequency === "OFF") return false;
  if (search.frequency === "IMMEDIATE" || !search.lastNotifiedAt) return true;
  // A little under a day or a week, so a job that runs at the same time each day never skips one.
  const gap = search.frequency === "DAILY" ? 20 * HOUR : 6.5 * 24 * HOUR;
  return now.getTime() - search.lastNotifiedAt.getTime() >= gap;
}

/**
 * Sends the digests that are due. Run by the daily maintenance job (and safe to run more
 * often). Each search is claimed by moving its "last checked" time before it is processed.
 */
export async function sendSavedSearchDigests(now = new Date()) {
  let announced = 0;
  let cursor: string | undefined;
  for (;;) {
    const batch: SearchRow[] = await prisma.savedSearch.findMany({ where: { frequency: { not: "OFF" } }, orderBy: { id: "asc" }, take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: SEARCH_ROW });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;
    for (const search of batch) {
      if (!isDue(search, now)) continue;
      const claimed = await prisma.savedSearch.updateMany({ where: { id: search.id, lastNotifiedAt: search.lastNotifiedAt }, data: { lastNotifiedAt: now } });
      if (!claimed.count) continue;
      try {
        announced += await processSavedSearch(search, now);
      } catch (error) {
        console.error(`[saved-search] could not process ${search.id}`, error);
      }
    }
  }
  return announced;
}

/** The most "immediate" searches checked after one profile change. */
export const IMMEDIATE_SEARCH_LIMIT = 200;

/**
 * Called after a worker changes their profile, availability or confirmation: tells the
 * employers whose "as soon as a worker matches" searches this profile now belongs to.
 */
export async function notifyImmediateSearches(profileId: string, now = new Date()) {
  const searches = await prisma.savedSearch.findMany({ where: { frequency: "IMMEDIATE" }, orderBy: { id: "asc" }, take: IMMEDIATE_SEARCH_LIMIT, select: SEARCH_ROW });
  let announced = 0;
  for (const search of searches) {
    try {
      announced += await processSavedSearch(search, now, profileId);
    } catch (error) {
      console.error(`[saved-search] could not process ${search.id}`, error);
    }
  }
  return announced;
}

/** The same, for the worker account whose profile just changed. Failures are logged, never thrown. */
export async function notifyImmediateSearchesForUser(userId: string, now = new Date()) {
  try {
    const profile = await prisma.candidateProfile.findUnique({ where: { userId }, select: { id: true } });
    return profile ? await notifyImmediateSearches(profile.id, now) : 0;
  } catch (error) {
    console.error("[saved-search] could not announce a changed profile", error);
    return 0;
  }
}
