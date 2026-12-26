import type { DocumentCategory, DocumentVisibility, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { getEmployerAccess } from "../entitlements";
import { fail } from "../errors";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertSingleLine } from "../text";
import { SEARCHABLE_CANDIDATE_WHERE } from "./candidates";
import { CV_MAX_BYTES } from "./cv";
import { MIME_TYPES, cleanFileName, detectFileKind, isImageKind } from "./files";
import { refreshCompleteness } from "./freshness";
import type { Actor } from "./jobs";

/**
 * A worker's portfolio: photographs of their work, certificates, training records and
 * work samples, kept next to the CV. Files are stored in the database and checked by
 * content: PDFs, and JPEG, PNG or WebP photographs.
 *
 * Who can open an item is the worker's choice, item by item:
 * - PRIVATE (the default): only the worker.
 * - UNLOCKED: employers who have paid to unlock the worker's contact details.
 * - PUBLIC: every employer who can see the profile. Photographs and work samples only;
 *   a certificate or any PDF can never be made public, so nothing with a name, number
 *   or signature on it becomes downloadable by mistake.
 * The CV keeps its own rules (lib/services/cv.ts, lib/services/unlocks.ts) untouched.
 */
export const MAX_DOCUMENTS = 5;
export const MAX_PHOTOS = 10;
export const DOCUMENT_LABEL_MAX = 60;
export const DOCUMENT_DESCRIPTION_MAX = 300;

export const DOCUMENT_CATEGORIES = ["WORK_PHOTO", "PROJECT_PHOTO", "CERTIFICATE", "TRAINING", "WORK_SAMPLE", "OTHER"] as const;
export const documentCategoryLabels: Record<DocumentCategory, string> = {
  WORK_PHOTO: "Work photograph",
  PROJECT_PHOTO: "Project photograph",
  CERTIFICATE: "Certificate",
  TRAINING: "Training document",
  WORK_SAMPLE: "Work sample",
  OTHER: "Supporting document",
};
export const DOCUMENT_VISIBILITIES = ["PRIVATE", "UNLOCKED", "PUBLIC"] as const;
export const documentVisibilityLabels: Record<DocumentVisibility, { name: string; detail: string }> = {
  PRIVATE: { name: "Only me", detail: "Nobody else can open it." },
  UNLOCKED: { name: "Employers who unlocked me", detail: "Only an employer who has paid to unlock your contact details." },
  PUBLIC: { name: "On my profile", detail: "Every employer who views your profile. Photographs only." },
};
/** Only pictures of work can be shown on the profile. */
const PUBLIC_CATEGORIES: readonly DocumentCategory[] = ["WORK_PHOTO", "PROJECT_PHOTO", "WORK_SAMPLE"];

export function canBePublic(item: { category: DocumentCategory; mimeType: string }) {
  return item.mimeType.startsWith("image/") && PUBLIC_CATEGORIES.includes(item.category);
}

function requireCandidate(actor: Actor | null): asserts actor is Actor {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE") fail("Only candidate accounts can add documents.");
}

type Details = { label: string; description?: string; category?: string; trade?: string; visibility?: string };

function checkDetails(input: Details, mimeType: string) {
  const label = input.label.trim();
  if (label.length < 2 || label.length > DOCUMENT_LABEL_MAX) fail(`Give the document a name between 2 and ${DOCUMENT_LABEL_MAX} characters, for example “Degree certificate”.`);
  assertSingleLine(label, "Document name");
  const description = (input.description ?? "").trim();
  if (description.length > DOCUMENT_DESCRIPTION_MAX) fail(`The description must be ${DOCUMENT_DESCRIPTION_MAX} characters or fewer.`);
  const trade = (input.trade ?? "").trim();
  if (trade.length > 60) fail("The trade or skill must be 60 characters or fewer.");
  assertSingleLine(trade, "Trade or skill");
  const category = input.category === undefined || input.category === "" ? "OTHER" : DOCUMENT_CATEGORIES.find((item) => item === input.category);
  if (!category) fail("Choose what kind of item this is.");
  const visibility = input.visibility === undefined || input.visibility === "" ? "PRIVATE" : DOCUMENT_VISIBILITIES.find((item) => item === input.visibility);
  if (!visibility) fail("Choose who can see this item.");
  if (visibility === "PUBLIC" && !canBePublic({ category, mimeType })) {
    fail("Only photographs of your work can be shown on your profile. Certificates and documents can be shared with employers who unlocked you, or kept private.");
  }
  return { label, description: description || null, trade: trade || null, category, visibility };
}

export async function saveCandidateDocument(actor: Actor | null, input: Details & { fileName: string; bytes: Uint8Array }) {
  requireCandidate(actor);
  const { bytes } = input;
  const labelOnly = input.label.trim();
  if (labelOnly.length < 2 || labelOnly.length > DOCUMENT_LABEL_MAX) fail(`Give the document a name between 2 and ${DOCUMENT_LABEL_MAX} characters, for example “Degree certificate”.`);
  if (!bytes.byteLength) fail("Choose a PDF or a photograph to upload.");
  if (bytes.byteLength > CV_MAX_BYTES) fail("Each file must be 2 MB or smaller.");
  const kind = detectFileKind(bytes);
  if (!kind) fail("Documents must be PDF files, and photographs JPEG, PNG or WebP. Scans can be saved as PDF from most phones and computers.");
  const mimeType = MIME_TYPES[kind];
  const details = checkDetails(input, mimeType);
  await enforceRateLimit(rateLimitKey("document-upload", actor.id), RATE_LIMITS.portfolioUpload);

  const image = isImageKind(kind);
  const sameKind: Prisma.CandidateDocumentWhereInput = { userId: actor.id, mimeType: image ? { startsWith: "image/" } : "application/pdf" };
  if ((await prisma.candidateDocument.count({ where: sameKind })) >= (image ? MAX_PHOTOS : MAX_DOCUMENTS)) {
    fail(image ? `You can keep up to ${MAX_PHOTOS} photographs. Remove one to add another.` : `You can keep up to ${MAX_DOCUMENTS} documents. Remove one to add another.`);
  }
  const last = await prisma.candidateDocument.aggregate({ where: { userId: actor.id }, _max: { position: true } });
  const created = await prisma.candidateDocument.create({
    data: { userId: actor.id, ...details, mimeType, fileName: cleanFileName(input.fileName, kind), sizeBytes: bytes.byteLength, data: Buffer.from(bytes), position: (last._max.position ?? -1) + 1 },
    select: { id: true, label: true },
  });
  await refreshCompleteness(actor.id);
  return created;
}

/** Changes the details or visibility of one of the worker's own items. The file itself is not replaced. */
export async function updateCandidateDocument(actor: Actor | null, input: Details & { documentId: string }) {
  requireCandidate(actor);
  const existing = await prisma.candidateDocument.findFirst({ where: { id: input.documentId, userId: actor.id }, select: { id: true, mimeType: true } });
  if (!existing) fail("Document not found.");
  await prisma.candidateDocument.update({ where: { id: existing.id }, data: checkDetails(input, existing.mimeType) });
}

/** Moves one of the worker's own items one place up or down in the order employers see. */
export async function moveCandidateDocument(actor: Actor | null, input: { documentId: string; direction: string }) {
  requireCandidate(actor);
  if (input.direction !== "up" && input.direction !== "down") fail("Choose a direction.");
  await prisma.$transaction(async (tx) => {
    const items = await tx.candidateDocument.findMany({ where: { userId: actor.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: { id: true } });
    const index = items.findIndex((item) => item.id === input.documentId);
    if (index < 0) fail("Document not found.");
    const target = input.direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    // Renumbered from the top, so items created before ordering existed (all at 0) end up in a definite order too.
    for (const [position, item] of items.entries()) await tx.candidateDocument.update({ where: { id: item.id }, data: { position } });
  });
}

export async function deleteCandidateDocument(actor: Actor | null, input: { documentId: string }) {
  requireCandidate(actor);
  const removed = await prisma.candidateDocument.deleteMany({ where: { id: input.documentId, userId: actor.id } });
  if (!removed.count) fail("Document not found.");
  await refreshCompleteness(actor.id);
}

const ITEM_SELECT = { id: true, label: true, description: true, category: true, trade: true, mimeType: true, visibility: true, fileName: true, sizeBytes: true, createdAt: true } as const;
const ITEM_ORDER: Prisma.CandidateDocumentOrderByWithRelationInput[] = [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }];

/** The candidate's documents without their file contents. */
export function listCandidateDocuments(userId: string) {
  return prisma.candidateDocument.findMany({ where: { userId }, orderBy: ITEM_ORDER, select: ITEM_SELECT });
}

const DOCUMENT_FILE = { fileName: true, mimeType: true, data: true } as const;

/** One of the signed-in candidate's own documents. */
export async function getOwnDocumentFile(actor: Actor | null, documentId: string) {
  if (actor?.userType !== "CANDIDATE" || !documentId) return null;
  return prisma.candidateDocument.findFirst({ where: { id: documentId, userId: actor.id }, select: DOCUMENT_FILE });
}

/**
 * A document behind one application, for the employer who received it. The candidate must
 * have attached this document to this application, and must not have withdrawn. Returns
 * null otherwise, so callers answer "not found".
 */
export async function getApplicantDocumentFile(actor: Actor | null, applicationId: string, documentId: string) {
  if (actor?.userType !== "EMPLOYER" || !applicationId || !documentId) return null;
  const share = await prisma.applicationDocument.findFirst({
    where: {
      applicationId,
      documentId,
      application: { employerId: actor.id, job: { employerId: actor.id }, status: { not: "WITHDRAWN" } },
    },
    select: { document: { select: DOCUMENT_FILE } },
  });
  return share?.document ?? null;
}

/** What this employer may see of one worker's account: nothing, the profile, or the unlocked contact. */
async function employerReach(actor: Actor, profileId: string, now: Date): Promise<{ userId: string; unlocked: boolean } | null> {
  const unlock = await prisma.contactUnlock.findFirst({ where: { employerId: actor.id, status: "UNLOCKED", candidate: { candidateProfile: { id: profileId } } }, select: { candidateId: true } });
  if (unlock) return { userId: unlock.candidateId, unlocked: true };
  const access = await getEmployerAccess(prisma, actor.id, now);
  if (!access) return null;
  const profile = await prisma.candidateProfile.findFirst({ where: { AND: [{ id: profileId }, SEARCHABLE_CANDIDATE_WHERE, { workType: { in: [...access.workTypes] } }] }, select: { userId: true } });
  return profile ? { userId: profile.userId, unlocked: false } : null;
}

/**
 * The portfolio items of a worker that this employer may open: public ones for an
 * employer who can see the profile, plus the "unlocked" ones once they have unlocked
 * the worker. Private items are never listed. No file contents.
 */
export async function listPortfolioForEmployer(actor: Actor | null, profileId: string, now = new Date()) {
  if (actor?.userType !== "EMPLOYER" || !profileId) return [];
  const reach = await employerReach(actor, profileId, now);
  if (!reach) return [];
  return prisma.candidateDocument.findMany({
    where: { userId: reach.userId, visibility: { in: reach.unlocked ? ["PUBLIC", "UNLOCKED"] : ["PUBLIC"] } },
    orderBy: ITEM_ORDER,
    select: { id: true, label: true, description: true, category: true, trade: true, mimeType: true, visibility: true, createdAt: true },
  });
}

/** One portfolio file for an employer, under the same rules as the list. Null otherwise, so callers answer "not found". */
export async function getPortfolioFileForEmployer(actor: Actor | null, profileId: string, documentId: string, now = new Date()) {
  if (actor?.userType !== "EMPLOYER" || !profileId || !documentId) return null;
  const reach = await employerReach(actor, profileId, now);
  if (!reach) return null;
  return prisma.candidateDocument.findFirst({
    where: { id: documentId, userId: reach.userId, visibility: { in: reach.unlocked ? ["PUBLIC", "UNLOCKED"] : ["PUBLIC"] } },
    select: DOCUMENT_FILE,
  });
}
