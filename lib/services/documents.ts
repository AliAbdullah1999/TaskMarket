import { prisma } from "../db";
import { fail } from "../errors";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertSingleLine } from "../text";
import { CV_MAX_BYTES, cleanCvFileName, looksLikePdf } from "./cv";
import type { Actor } from "./jobs";

/**
 * Extra documents a candidate keeps next to their CV: certificates, a portfolio,
 * references. The rules are the CV's rules: PDF only, checked by content, stored in the
 * database, and downloadable only by the candidate and by employers of applications the
 * candidate attached the document to, until the application is withdrawn.
 */
export const MAX_DOCUMENTS = 5;
export const DOCUMENT_LABEL_MAX = 60;

function requireCandidate(actor: Actor | null): asserts actor is Actor {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE") fail("Only candidate accounts can add documents.");
}

export async function saveCandidateDocument(actor: Actor | null, input: { label: string; fileName: string; bytes: Uint8Array }) {
  requireCandidate(actor);
  const label = input.label.trim();
  if (label.length < 2 || label.length > DOCUMENT_LABEL_MAX) fail(`Give the document a name between 2 and ${DOCUMENT_LABEL_MAX} characters, for example “Degree certificate”.`);
  assertSingleLine(label, "Document name");
  const { bytes } = input;
  if (!bytes.byteLength) fail("Choose a PDF file to upload.");
  if (bytes.byteLength > CV_MAX_BYTES) fail("Each document must be 2 MB or smaller.");
  if (!looksLikePdf(bytes)) fail("Documents must be PDF files. Scans and images can be saved as PDF from most phones and computers.");
  await enforceRateLimit(rateLimitKey("document-upload", actor.id), RATE_LIMITS.cvUpload);
  if ((await prisma.candidateDocument.count({ where: { userId: actor.id } })) >= MAX_DOCUMENTS) {
    fail(`You can keep up to ${MAX_DOCUMENTS} documents. Remove one to add another.`);
  }
  return prisma.candidateDocument.create({
    data: { userId: actor.id, label, fileName: cleanCvFileName(input.fileName), sizeBytes: bytes.byteLength, data: Buffer.from(bytes) },
    select: { id: true, label: true },
  });
}

export async function deleteCandidateDocument(actor: Actor | null, input: { documentId: string }) {
  requireCandidate(actor);
  const removed = await prisma.candidateDocument.deleteMany({ where: { id: input.documentId, userId: actor.id } });
  if (!removed.count) fail("Document not found.");
}

/** The candidate's documents without their file contents. */
export function listCandidateDocuments(userId: string) {
  return prisma.candidateDocument.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true, fileName: true, sizeBytes: true, createdAt: true },
  });
}

const DOCUMENT_FILE = { fileName: true, data: true } as const;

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
