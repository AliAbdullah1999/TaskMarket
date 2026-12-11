import { prisma } from "../db";
import { fail } from "../errors";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import type { Actor } from "./jobs";

/** Kept small so the file fits in one server request on every host (Vercel caps request bodies at 4.5 MB). */
export const CV_MAX_BYTES = 2 * 1024 * 1024;
const CV_MAX_LABEL = "2 MB";

/**
 * Keeps only the base name and characters that are safe in a download header, in any
 * script. The name is shown to employers, so it is treated like any other user text.
 */
export function cleanCvFileName(raw: string) {
  const base = (raw.split(/[\\/]/).pop() ?? "").normalize("NFC");
  const stem = base
    .replace(/\.pdf$/i, "")
    .replace(/[^\p{L}\p{N} _()\-]/gu, "_")
    .replace(/[\s_]{2,}/g, " ")
    .trim()
    .slice(0, 80);
  return `${stem || "CV"}.pdf`;
}

/** A PDF starts with "%PDF-". The specification tolerates a little leading junk, so the first 1 KB is searched. */
export function looksLikePdf(bytes: Uint8Array) {
  return Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-", 0, "latin1");
}

function requireCandidate(actor: Actor | null): asserts actor is Actor {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType !== "CANDIDATE") fail("Only candidate accounts can add a CV.");
}

/**
 * Saves the signed-in candidate's CV, replacing any earlier one. Only PDF is accepted:
 * the content is checked, not the file extension or the type the browser reported.
 */
export async function saveCandidateCv(actor: Actor | null, input: { fileName: string; bytes: Uint8Array }) {
  requireCandidate(actor);
  const { bytes } = input;
  if (!bytes.byteLength) fail("Choose a PDF file to upload.");
  if (bytes.byteLength > CV_MAX_BYTES) fail(`Your CV must be ${CV_MAX_LABEL} or smaller.`);
  if (!looksLikePdf(bytes)) fail("Your CV must be a PDF file. In Word or Google Docs, use “Save as PDF” or “Download as PDF”.");
  await enforceRateLimit(rateLimitKey("cv-upload", actor.id), RATE_LIMITS.cvUpload);

  const data = { fileName: cleanCvFileName(input.fileName), sizeBytes: bytes.byteLength, data: Buffer.from(bytes) };
  await prisma.candidateCv.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data });
  return { fileName: data.fileName, sizeBytes: data.sizeBytes };
}

export async function deleteCandidateCv(actor: Actor | null) {
  requireCandidate(actor);
  const removed = await prisma.candidateCv.deleteMany({ where: { userId: actor.id } });
  if (!removed.count) fail("You have not uploaded a CV.");
}

/** Name, size and date of a candidate's CV, without loading the file. */
export function getCvSummary(userId: string) {
  return prisma.candidateCv.findUnique({ where: { userId }, select: { fileName: true, sizeBytes: true, updatedAt: true } });
}

const CV_FILE = { fileName: true, data: true } as const;

/** The signed-in candidate's own CV file. */
export async function getOwnCvFile(actor: Actor | null) {
  if (actor?.userType !== "CANDIDATE") return null;
  return prisma.candidateCv.findUnique({ where: { userId: actor.id }, select: CV_FILE });
}

/**
 * The CV behind one application, for the employer who received it. All of these must hold:
 * the application was sent to this employer, the candidate chose to include their CV, and
 * the candidate has not withdrawn. Returns null otherwise, so callers answer "not found".
 */
export async function getApplicantCvFile(actor: Actor | null, applicationId: string) {
  if (actor?.userType !== "EMPLOYER" || !applicationId) return null;
  const application = await prisma.jobApplication.findFirst({
    where: { id: applicationId, employerId: actor.id, job: { employerId: actor.id }, cvShared: true, status: { not: "WITHDRAWN" } },
    select: { candidateId: true },
  });
  if (!application) return null;
  return prisma.candidateCv.findUnique({ where: { userId: application.candidateId }, select: CV_FILE });
}

/** Response for a CV download: always an attachment, never rendered inside the site. */
export function cvDownloadResponse(file: { fileName: string; data: Uint8Array }) {
  const ascii = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(Buffer.from(file.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(file.data.byteLength),
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
