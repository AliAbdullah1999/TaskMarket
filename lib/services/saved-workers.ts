import type { Prisma } from "@prisma/client";
import { PAGE_SIZE } from "../constants";
import { prisma } from "../db";
import { getEmployerAccess } from "../entitlements";
import { fail } from "../errors";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertSingleLine } from "../text";
import { isUniqueViolation } from "../transactions";
import { PUBLIC_CANDIDATE_SELECT, type PublicCandidate, SEARCHABLE_CANDIDATE_WHERE } from "./candidates";
import type { Actor } from "./jobs";

/**
 * An employer's saved workers, the folders they sort them into, and their private notes.
 * Every row carries the employer's id and every query here filters on the signed-in
 * employer's own id, so one employer can never read or change another's list. Workers
 * cannot see any of it. Saving a worker reveals nothing new: the list shows the same
 * technical profile as the search, and a name only for workers already unlocked.
 */
export const DEFAULT_FOLDERS = ["Favorites", "To Contact", "Shortlisted", "Previously Contacted", "Potential Hires"] as const;
export const MAX_FOLDERS = 30;
export const MAX_SAVED_WORKERS = 500;
export const FOLDER_NAME_MAX = 40;
export const NOTE_MAX = 1000;
export const MAX_NOTES_PER_WORKER = 50;

function requireEmployer(actor: Actor | null): asserts actor is Actor {
  if (actor?.userType !== "EMPLOYER") fail("Employer access required.");
}

function cleanFolderName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || name.length > FOLDER_NAME_MAX) fail(`Give the folder a name of up to ${FOLDER_NAME_MAX} characters.`);
  assertSingleLine(name, "Folder name");
  return name;
}

/** Creates the suggested folders for an employer who has none and has saved nobody yet. */
export async function ensureDefaultFolders(actor: Actor | null) {
  requireEmployer(actor);
  const [folders, saved] = await Promise.all([prisma.candidateFolder.count({ where: { employerId: actor.id } }), prisma.savedCandidate.count({ where: { employerId: actor.id } })]);
  if (folders || saved) return;
  await prisma.candidateFolder.createMany({ data: DEFAULT_FOLDERS.map((name) => ({ employerId: actor.id, name })), skipDuplicates: true });
}

export async function listFolders(actor: Actor | null) {
  requireEmployer(actor);
  const [folders, unfiled, total] = await Promise.all([
    prisma.candidateFolder.findMany({ where: { employerId: actor.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, _count: { select: { saved: true } } } }),
    prisma.savedCandidate.count({ where: { employerId: actor.id, folderId: null } }),
    prisma.savedCandidate.count({ where: { employerId: actor.id } }),
  ]);
  return { folders: folders.map((folder) => ({ id: folder.id, name: folder.name, count: folder._count.saved })), unfiled, total };
}

export async function createFolder(actor: Actor | null, input: { name: string }) {
  requireEmployer(actor);
  const name = cleanFolderName(input.name);
  await enforceRateLimit(rateLimitKey("saved-change", actor.id), RATE_LIMITS.savedChange);
  if ((await prisma.candidateFolder.count({ where: { employerId: actor.id } })) >= MAX_FOLDERS) fail(`You can keep up to ${MAX_FOLDERS} folders.`);
  // "Site A" and "site a" are the same folder to a person, whatever the database thinks.
  if (await prisma.candidateFolder.findFirst({ where: { employerId: actor.id, name: { equals: name, mode: "insensitive" } }, select: { id: true } })) fail("You already have a folder with this name.");
  try {
    return await prisma.candidateFolder.create({ data: { employerId: actor.id, name }, select: { id: true, name: true } });
  } catch (error) {
    if (isUniqueViolation(error)) fail("You already have a folder with this name.");
    throw error;
  }
}

export async function renameFolder(actor: Actor | null, input: { folderId: string; name: string }) {
  requireEmployer(actor);
  const name = cleanFolderName(input.name);
  if (await prisma.candidateFolder.findFirst({ where: { employerId: actor.id, id: { not: input.folderId }, name: { equals: name, mode: "insensitive" } }, select: { id: true } })) fail("You already have a folder with this name.");
  try {
    const updated = await prisma.candidateFolder.updateMany({ where: { id: input.folderId, employerId: actor.id }, data: { name } });
    if (!updated.count) fail("Folder not found.");
  } catch (error) {
    if (isUniqueViolation(error)) fail("You already have a folder with this name.");
    throw error;
  }
}

/** Deletes a folder. The workers in it stay saved, without a folder. */
export async function deleteFolder(actor: Actor | null, folderId: string) {
  requireEmployer(actor);
  const removed = await prisma.candidateFolder.deleteMany({ where: { id: folderId, employerId: actor.id } });
  if (!removed.count) fail("Folder not found.");
}

async function ownFolderId(employerId: string, folderId: string | undefined) {
  if (!folderId) return null;
  const folder = await prisma.candidateFolder.findFirst({ where: { id: folderId, employerId }, select: { id: true } });
  if (!folder) fail("Folder not found.");
  return folder.id;
}

/** The worker behind a profile this employer has unlocked, or null. */
async function unlockedWorkerId(employerId: string, profileId: string) {
  const unlock = await prisma.contactUnlock.findFirst({ where: { employerId, status: "UNLOCKED", candidate: { candidateProfile: { id: profileId } } }, select: { candidateId: true } });
  return unlock?.candidateId ?? null;
}

/**
 * The worker behind a profile, only if this employer may see it: the profile is in their
 * search (visible, and in a category their plan covers) or they already unlocked it.
 */
async function visibleWorkerId(actor: Actor, profileId: string, now: Date) {
  if (!profileId) fail("This worker's profile is no longer available.");
  const unlocked = await unlockedWorkerId(actor.id, profileId);
  if (unlocked) return unlocked;
  const access = await getEmployerAccess(prisma, actor.id, now);
  if (!access) fail("An active plan is needed to save workers.");
  const profile = await prisma.candidateProfile.findFirst({ where: { AND: [{ id: profileId }, SEARCHABLE_CANDIDATE_WHERE, { workType: { in: [...access.workTypes] } }] }, select: { userId: true } });
  if (!profile) fail("This worker's profile is no longer available.");
  return profile.userId;
}

/** Saves a worker, optionally straight into a folder. A worker can be saved once. */
export async function saveWorker(actor: Actor | null, input: { profileId: string; folderId?: string }, now = new Date()) {
  requireEmployer(actor);
  const candidateId = await visibleWorkerId(actor, input.profileId, now);
  const folderId = await ownFolderId(actor.id, input.folderId);
  await enforceRateLimit(rateLimitKey("saved-change", actor.id), RATE_LIMITS.savedChange, now);
  if ((await prisma.savedCandidate.count({ where: { employerId: actor.id } })) >= MAX_SAVED_WORKERS) fail(`You can keep up to ${MAX_SAVED_WORKERS} saved workers. Remove some to save more.`);
  try {
    return await prisma.savedCandidate.create({ data: { employerId: actor.id, candidateId, folderId }, select: { id: true, folderId: true } });
  } catch (error) {
    if (isUniqueViolation(error)) fail("This worker is already in your saved workers.");
    throw error;
  }
}

const savedOf = (employerId: string, profileId: string): Prisma.SavedCandidateWhereInput => ({ employerId, candidate: { candidateProfile: { id: profileId } } });

export async function removeSavedWorker(actor: Actor | null, profileId: string) {
  requireEmployer(actor);
  const removed = await prisma.savedCandidate.deleteMany({ where: savedOf(actor.id, profileId) });
  if (!removed.count) fail("This worker is not in your saved workers.");
}

/** Moves a saved worker to another of the employer's folders, or out of any folder. */
export async function moveSavedWorker(actor: Actor | null, input: { profileId: string; folderId?: string }) {
  requireEmployer(actor);
  const folderId = await ownFolderId(actor.id, input.folderId);
  const moved = await prisma.savedCandidate.updateMany({ where: savedOf(actor.id, input.profileId), data: { folderId } });
  if (!moved.count) fail("This worker is not in your saved workers.");
}

/** Whether the employer saved this profile, and in which folder. */
export async function getSavedState(actor: Actor | null, profileId: string) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return null;
  return prisma.savedCandidate.findFirst({ where: savedOf(actor.id, profileId), select: { id: true, folderId: true, createdAt: true } });
}

/** Of these profiles, the ones the employer has saved. One query for a page of search results. */
export async function savedProfileIds(actor: Actor | null, profileIds: string[]) {
  if (actor?.userType !== "EMPLOYER" || !profileIds.length) return new Set<string>();
  const rows = await prisma.savedCandidate.findMany({ where: { employerId: actor.id, candidate: { candidateProfile: { id: { in: profileIds } } } }, select: { candidate: { select: { candidateProfile: { select: { id: true } } } } } });
  return new Set(rows.flatMap((row) => row.candidate.candidateProfile?.id ?? []));
}

/**
 * Adds a private note about a worker the employer has saved or unlocked. Notes are the
 * employer's own records: no query that serves a worker ever selects them.
 */
export async function addWorkerNote(actor: Actor | null, input: { profileId: string; body: string }, now = new Date()) {
  requireEmployer(actor);
  const body = input.body.trim();
  if (!body) fail("Write a note first.");
  if (body.length > NOTE_MAX) fail(`A note can be up to ${NOTE_MAX.toLocaleString("en-PK")} characters.`);
  const saved = await prisma.savedCandidate.findFirst({ where: savedOf(actor.id, input.profileId), select: { candidateId: true } });
  const candidateId = saved?.candidateId ?? (await unlockedWorkerId(actor.id, input.profileId));
  if (!candidateId) fail("Save or unlock this worker before adding a note.");
  await enforceRateLimit(rateLimitKey("saved-change", actor.id), RATE_LIMITS.savedChange, now);
  if ((await prisma.employerNote.count({ where: { employerId: actor.id, candidateId } })) >= MAX_NOTES_PER_WORKER) fail(`You can keep up to ${MAX_NOTES_PER_WORKER} notes per worker. Delete an old one first.`);
  return prisma.employerNote.create({ data: { employerId: actor.id, candidateId, body }, select: { id: true } });
}

export async function deleteWorkerNote(actor: Actor | null, noteId: string) {
  requireEmployer(actor);
  const removed = await prisma.employerNote.deleteMany({ where: { id: noteId, employerId: actor.id } });
  if (!removed.count) fail("Note not found.");
}

/** The employer's own notes about one worker, newest first. */
export async function listWorkerNotes(actor: Actor | null, profileId: string) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return [];
  return prisma.employerNote.findMany({
    where: { employerId: actor.id, candidate: { candidateProfile: { id: profileId } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: MAX_NOTES_PER_WORKER,
    select: { id: true, body: true, createdAt: true },
  });
}

export type SavedWorkerItem = {
  id: string;
  profileId: string | null;
  folderId: string | null;
  savedAt: Date;
  /** The technical profile, when the employer may still see it. */
  profile: PublicCandidate | null;
  /** Set only for workers this employer has unlocked. */
  unlockedName: string | null;
  notes: { id: string; body: string; createdAt: Date }[];
};

/**
 * One page of the employer's saved workers, optionally from one folder ("none" for
 * workers without a folder) and narrowed by a word in the headline, skills or the
 * employer's own notes. A worker who hid their profile since being saved stays in the
 * list as "no longer available", without any profile data.
 */
export async function listSavedWorkers(actor: Actor | null, input: { folderId?: string; q?: string; page?: number } = {}, now = new Date()) {
  requireEmployer(actor);
  const q = (input.q ?? "").trim().slice(0, 100);
  const where: Prisma.SavedCandidateWhereInput = {
    employerId: actor.id,
    ...(input.folderId === "none" ? { folderId: null } : input.folderId ? { folderId: input.folderId } : {}),
    ...(q
      ? {
          OR: [
            { candidate: { candidateProfile: { OR: [{ headline: { contains: q, mode: "insensitive" } }, { skillsNormalized: { has: q.toLowerCase() } }] } } },
            { candidate: { notesAboutMe: { some: { employerId: actor.id, body: { contains: q, mode: "insensitive" } } } } },
          ],
        }
      : {}),
  };
  const total = await prisma.savedCandidate.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(input.page ?? 1)), pageCount);
  const rows = await prisma.savedCandidate.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: { id: true, candidateId: true, folderId: true, createdAt: true, candidate: { select: { candidateProfile: { select: { id: true } } } } },
  });
  const candidateIds = rows.map((row) => row.candidateId);
  const access = await getEmployerAccess(prisma, actor.id, now);
  const [unlocks, notes, profiles] = await Promise.all([
    prisma.contactUnlock.findMany({ where: { employerId: actor.id, status: "UNLOCKED", candidateId: { in: candidateIds } }, select: { candidateId: true, candidate: { select: { fullName: true } } } }),
    prisma.employerNote.findMany({ where: { employerId: actor.id, candidateId: { in: candidateIds } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 300, select: { id: true, candidateId: true, body: true, createdAt: true } }),
    prisma.candidateProfile.findMany({ where: { userId: { in: candidateIds } }, select: { ...PUBLIC_CANDIDATE_SELECT, userId: true, isPublic: true, user: { select: { city: true, status: true, userType: true, emailVerifiedAt: true } } } }),
  ]);
  const unlockedNames = new Map(unlocks.map((unlock) => [unlock.candidateId, unlock.candidate.fullName]));
  const byUser = new Map(profiles.map((profile) => [profile.userId, profile]));
  const items: SavedWorkerItem[] = rows.map((row) => {
    const found = byUser.get(row.candidateId);
    const unlockedName = unlockedNames.get(row.candidateId) ?? null;
    const searchable = Boolean(found && found.isPublic && found.user.status === "ACTIVE" && found.user.userType === "CANDIDATE" && found.user.emailVerifiedAt && access?.workTypes.includes(found.workType));
    let profile: PublicCandidate | null = null;
    if (found && (searchable || unlockedName)) {
      // Only the public fields leave this function; the account fields above were for the visibility check.
      const { userId: _userId, isPublic: _isPublic, user, ...rest } = found;
      void _userId; void _isPublic;
      profile = { ...rest, user: { city: user.city } };
    }
    return { id: row.id, profileId: row.candidate.candidateProfile?.id ?? null, folderId: row.folderId, savedAt: row.createdAt, profile, unlockedName, notes: notes.filter((note) => note.candidateId === row.candidateId).map(({ candidateId: _c, ...note }) => (void _c, note)) };
  });
  return { items, total, page, pageCount, q };
}
