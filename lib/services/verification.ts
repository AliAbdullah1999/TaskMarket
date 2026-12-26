import type { Prisma, VerificationKind, VerificationStatus } from "@prisma/client";
import { SKILL_VERIFICATION_DAYS, verificationRetentionDays } from "../constants";
import { prisma } from "../db";
import { assertEmailVerified } from "../entitlements";
import { fail } from "../errors";
import { notifyVerificationReviewed } from "../notifications";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertPlainName, assertSingleLine } from "../text";
import { addDays } from "../time";
import { serializable } from "../transactions";
import { decryptCnic, encryptCnic, formatCnic, hashCnic, maskCnic, normalizeCnic } from "../verification-crypto";
import { CV_MAX_BYTES } from "./cv";
import { MIME_TYPES, cleanFileName, detectFileKind, isImageKind } from "./files";
import { createNotification } from "./inbox";
import type { Actor } from "./jobs";
import { logAdminAction, requireAdmin } from "./memberships";

/**
 * Verification. A member asks for something about their account to be checked and
 * uploads evidence; an administrator looks at it and approves or rejects with a reason.
 * Nothing here marks anything as verified by itself: an upload only creates a request.
 * There is no automated identity provider behind this; IDENTITY means "an administrator
 * compared the documents", and the pages say so.
 *
 * Privacy: CNIC numbers and uploaded files are read only by their owner and by
 * administrators (each administrator view of a file is audit-logged), never by employers,
 * and are deleted a set number of days after the decision (verificationRetentionDays).
 */
export const WORKER_VERIFICATION_KINDS = ["IDENTITY", "MOBILE", "SKILL", "EXPERIENCE"] as const;
export const VERIFICATION_KINDS = [...WORKER_VERIFICATION_KINDS, "EMPLOYER"] as const;
export const VERIFICATION_STATUSES = ["PENDING", "UNDER_REVIEW", "VERIFIED", "REJECTED", "EXPIRED"] as const;

export const verificationKindLabels: Record<VerificationKind, { name: string; badge: string; detail: string }> = {
  IDENTITY: { name: "Identity", badge: "Identity checked", detail: "Your CNIC and a photo of you, compared by our team." },
  MOBILE: { name: "Mobile number", badge: "Mobile checked", detail: "Our team calls the number on your account to confirm it reaches you." },
  SKILL: { name: "Skill", badge: "Skill checked", detail: "A certificate, licence or training record for a skill on your profile." },
  EXPERIENCE: { name: "Experience", badge: "Experience checked", detail: "An experience letter or a reference our team can contact." },
  EMPLOYER: { name: "Business", badge: "Verified", detail: "Your business or yourself as an employer, checked by our team." },
};

/** What a member sees. NOT_SUBMITTED is the absence of any request. */
export type VerificationState = VerificationStatus | "NOT_SUBMITTED";
export const verificationStatusMeta: Record<VerificationState, { label: string; tone: "green" | "amber" | "red" | "blue" | "slate" }> = {
  NOT_SUBMITTED: { label: "Not submitted", tone: "slate" },
  PENDING: { label: "Waiting for review", tone: "amber" },
  UNDER_REVIEW: { label: "Under review", tone: "blue" },
  VERIFIED: { label: "Verified", tone: "green" },
  REJECTED: { label: "Not approved", tone: "red" },
  EXPIRED: { label: "Expired", tone: "slate" },
};

export const DOCUMENT_ROLES = ["CNIC_FRONT", "CNIC_BACK", "SELFIE", "SUPPORTING"] as const;
export type DocumentRole = (typeof DOCUMENT_ROLES)[number];
export const documentRoleLabels: Record<DocumentRole, string> = { CNIC_FRONT: "CNIC front", CNIC_BACK: "CNIC back", SELFIE: "Photo of you", SUPPORTING: "Supporting document" };
export const MAX_VERIFICATION_FILES = 4;

const OPEN: VerificationStatus[] = ["PENDING", "UNDER_REVIEW"];
const CONTACT_PHONE = /^[+\d][\d\s-]{6,17}$/;

export type VerificationFile = { role: string; fileName: string; bytes: Uint8Array };
export type VerificationInput = {
  kind: string;
  statement?: string;
  cnic?: string;
  employerKind?: string;
  businessName?: string;
  registrationNumber?: string;
  representativeName?: string;
  representativeRole?: string;
  contactPhone?: string;
  files?: VerificationFile[];
};

/** Rows that currently count as verified. */
export function verifiedWhere(kind: VerificationKind, now = new Date()): Prisma.VerificationRequestWhereInput {
  return { kind, status: "VERIFIED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/** All the files of one request together. Keeps a submission inside the hosting platform's request limit. */
export const VERIFICATION_TOTAL_MAX_BYTES = 4 * 1024 * 1024;

function checkFiles(files: VerificationFile[]) {
  if (files.length > MAX_VERIFICATION_FILES) fail(`Upload up to ${MAX_VERIFICATION_FILES} files.`);
  if (files.reduce((sum, file) => sum + file.bytes.byteLength, 0) > VERIFICATION_TOTAL_MAX_BYTES) fail("Together the files must be 4 MB or smaller. Take the photos at a lower resolution, or crop them, and try again.");
  return files.map((file) => {
    const role = DOCUMENT_ROLES.find((item) => item === file.role);
    if (!role) fail("Unknown document type.");
    if (!file.bytes.byteLength) fail(`${documentRoleLabels[role]}: choose a file to upload.`);
    if (file.bytes.byteLength > CV_MAX_BYTES) fail(`${documentRoleLabels[role]}: the file must be 2 MB or smaller.`);
    const kind = detectFileKind(file.bytes);
    if (!kind) fail(`${documentRoleLabels[role]}: upload a JPEG, PNG or WebP photo, or a PDF.`);
    if (role === "SELFIE" && !isImageKind(kind)) fail("The photo of you must be an image (JPEG, PNG or WebP), not a PDF.");
    return { role, fileName: cleanFileName(file.fileName, kind), mimeType: MIME_TYPES[kind], sizeBytes: file.bytes.byteLength, data: Buffer.from(file.bytes) };
  });
}

/**
 * Sends a verification request. Workers may ask for identity, mobile, skill and experience
 * checks; employers for the business check. One request of a kind can be open at a time,
 * and a rejected or expired one can be sent again.
 */
export async function submitVerification(actor: Actor | null, input: VerificationInput, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const kind = VERIFICATION_KINDS.find((item) => item === input.kind);
  if (!kind) fail("Choose what you would like verified.");
  if (actor.userType === "EMPLOYER" ? kind !== "EMPLOYER" : actor.userType !== "CANDIDATE" || kind === "EMPLOYER") {
    fail(actor.userType === "EMPLOYER" ? "Employer accounts can request the business verification only." : "This verification is not available for your account.");
  }
  await assertEmailVerified(prisma, actor.id, "requesting a verification");

  const statement = (input.statement ?? "").trim();
  if (statement.length > 600) fail("Keep the description to 600 characters or fewer.");
  const files = checkFiles(input.files ?? []);
  const has = (role: DocumentRole) => files.some((file) => file.role === role);
  const data: Prisma.VerificationRequestUncheckedCreateInput = { userId: actor.id, kind, statement: statement || null };

  if (kind === "IDENTITY") {
    const cnic = normalizeCnic(input.cnic ?? "");
    if (!cnic) fail("Enter your 13-digit CNIC number, for example 35202-1234567-1.");
    if (!has("CNIC_FRONT") || !has("CNIC_BACK")) fail("Upload a photo of the front and of the back of your CNIC.");
    if (!has("SELFIE")) fail("Upload a clear photo of yourself holding your CNIC, so our team can compare the two.");
    data.cnicEncrypted = encryptCnic(cnic);
    data.cnicHash = hashCnic(cnic);
  } else if (kind === "MOBILE") {
    const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { phone: true } });
    if (!user?.phone) fail("Add your mobile number in Account settings first.");
    if (files.length) fail("No documents are needed to verify a mobile number.");
    data.phone = user.phone;
  } else if (kind === "SKILL") {
    if (statement.length < 3) fail("Say which skill the certificate is for.");
    if (!has("SUPPORTING")) fail("Upload the certificate, licence or training record for this skill.");
  } else if (kind === "EXPERIENCE") {
    if (statement.length < 20) fail("Describe the experience: where you worked, what you did and for how long (at least 20 characters). Add a reference our team can contact if you have no letter.");
  } else {
    const employerKind = input.employerKind === "INDIVIDUAL" || input.employerKind === "REGISTERED_BUSINESS" ? input.employerKind : null;
    if (!employerKind) fail("Choose whether you hire as an individual or as a registered business.");
    const businessName = (input.businessName ?? "").trim();
    const registrationNumber = (input.registrationNumber ?? "").trim();
    const representativeName = (input.representativeName ?? "").trim();
    const representativeRole = (input.representativeRole ?? "").trim();
    const contactPhone = (input.contactPhone ?? "").trim();
    if (businessName.length < 2 || businessName.length > 120) fail(employerKind === "INDIVIDUAL" ? "Enter your name or the name you hire under (2–120 characters)." : "Enter the registered business name (2–120 characters).");
    assertSingleLine(businessName, "Business name");
    if (representativeName.length < 2 || representativeName.length > 100) fail("Enter the name of the person responsible for this account.");
    assertPlainName(representativeName, "Representative name");
    if (representativeRole.length > 80) fail("The representative's role must be 80 characters or fewer.");
    assertSingleLine(representativeRole, "Representative role");
    if (!CONTACT_PHONE.test(contactPhone)) fail("Enter a contact phone number our team can call.");
    if (registrationNumber.length > 60) fail("The registration number must be 60 characters or fewer.");
    assertSingleLine(registrationNumber, "Registration number");
    // Individuals and small unregistered employers are welcome: only a registered business has to show a registration.
    if (employerKind === "REGISTERED_BUSINESS") {
      if (registrationNumber.length < 3) fail("Enter the business registration number (SECP, NTN or similar).");
      if (!has("SUPPORTING")) fail("Upload the registration certificate or another official document that shows the business name.");
    }
    Object.assign(data, { employerKind, businessName, registrationNumber: registrationNumber || null, representativeName, representativeRole: representativeRole || null, contactPhone });
  }
  if (kind !== "IDENTITY" && files.some((file) => file.role !== "SUPPORTING")) fail("Only supporting documents can be attached to this request.");

  await enforceRateLimit(rateLimitKey("verification-submit", actor.id), RATE_LIMITS.verificationSubmit, now);

  return serializable(async (tx) => {
    const current = await tx.verificationRequest.findFirst({ where: { userId: actor.id, kind, OR: [{ status: { in: OPEN } }, verifiedWhere(kind, now)] }, select: { status: true } });
    if (current?.status === "VERIFIED") fail("This is already verified.");
    if (current) fail("You already have a request of this kind waiting for review.");
    return tx.verificationRequest.create({ data: { ...data, documents: { create: files } }, select: { id: true, kind: true, status: true } });
  }, "Your request was sent twice at the same time. Refresh the page to see its status.");
}

/** Withdraws the member's own request before anyone has decided it. The uploaded files are deleted with it. */
export async function withdrawVerification(actor: Actor | null, requestId: string) {
  if (!actor) fail("Please log in to continue.");
  const removed = await prisma.verificationRequest.deleteMany({ where: { id: requestId, userId: actor.id, status: "PENDING" } });
  if (!removed.count) fail("This request is already being reviewed or has been decided.");
}

const OWNER_SELECT = {
  id: true, kind: true, status: true, statement: true, cnicEncrypted: true, phone: true, employerKind: true, businessName: true, registrationNumber: true,
  representativeName: true, reviewNote: true, reviewedAt: true, expiresAt: true, documentsPurgedAt: true, createdAt: true,
  documents: { orderBy: { createdAt: "asc" }, select: { id: true, role: true, fileName: true, sizeBytes: true } },
} satisfies Prisma.VerificationRequestSelect;

/** A VERIFIED request whose date has passed reads as EXPIRED even before the daily job marks it. */
function effectiveStatus(row: { status: VerificationStatus; expiresAt: Date | null }, now: Date): VerificationStatus {
  return row.status === "VERIFIED" && row.expiresAt && row.expiresAt <= now ? "EXPIRED" : row.status;
}

/** The member's own requests, newest first: their verification history. The CNIC is shown masked. */
export async function listMyVerifications(actor: Actor | null, now = new Date()) {
  if (!actor) return [];
  const rows = await prisma.verificationRequest.findMany({ where: { userId: actor.id }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50, select: OWNER_SELECT });
  return rows.map(({ cnicEncrypted, ...row }) => ({ ...row, status: effectiveStatus(row, now), cnicMasked: maskCnic(decryptCnic(cnicEncrypted)) }));
}

/** The current state of each kind for one account, from its most recent request. */
export async function getVerificationSummary(userId: string, kinds: readonly VerificationKind[], now = new Date()) {
  const rows = await prisma.verificationRequest.findMany({ where: { userId, kind: { in: [...kinds] } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { kind: true, status: true, expiresAt: true, reviewNote: true } });
  return kinds.map((kind) => {
    const latest = rows.find((row) => row.kind === kind);
    const state: VerificationState = latest ? effectiveStatus(latest, now) : "NOT_SUBMITTED";
    return { kind, state, reviewNote: state === "REJECTED" ? latest?.reviewNote ?? null : null };
  });
}

/** Which checks each of these accounts currently holds. One query for a whole page of search results. */
export async function verifiedKindsByUser(userIds: string[], now = new Date()) {
  const map = new Map<string, VerificationKind[]>();
  if (!userIds.length) return map;
  const rows = await prisma.verificationRequest.findMany({
    where: { userId: { in: userIds }, status: "VERIFIED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { userId: true, kind: true },
  });
  for (const row of rows) {
    const kinds = map.get(row.userId) ?? [];
    if (!kinds.includes(row.kind)) kinds.push(row.kind);
    map.set(row.userId, kinds);
  }
  return map;
}

const FILE_SELECT = { fileName: true, mimeType: true, data: true } as const;

/** One of the member's own uploaded files. Null for anyone else's, so callers answer "not found". */
export async function getOwnVerificationFile(actor: Actor | null, documentId: string) {
  if (!actor || !documentId) return null;
  return prisma.verificationDocument.findFirst({ where: { id: documentId, request: { userId: actor.id } }, select: FILE_SELECT });
}

/** A file for the administrator reviewing the request. Every view is written to the audit log. */
export async function getVerificationFileForAdmin(actor: Actor | null, documentId: string) {
  if (actor?.userType !== "ADMIN" || !documentId) return null;
  const file = await prisma.verificationDocument.findUnique({ where: { id: documentId }, select: { ...FILE_SELECT, role: true, requestId: true } });
  if (!file) return null;
  await prisma.adminAuditLog.create({ data: { adminId: actor.id, action: "VERIFICATION_DOCUMENT_VIEWED", targetType: "VerificationDocument", targetId: documentId, details: { requestId: file.requestId, role: file.role } } });
  return file;
}

export const VERIFICATION_PAGE_SIZE = 20;

/** The administrator queue, filtered by status and kind. Open requests come oldest first. */
export async function listVerificationRequests(actor: Actor | null, filter: { status?: string; kind?: string; page?: number } = {}) {
  requireAdmin(actor);
  const status = VERIFICATION_STATUSES.find((item) => item === filter.status);
  const kind = VERIFICATION_KINDS.find((item) => item === filter.kind);
  const where: Prisma.VerificationRequestWhereInput = { ...(filter.status === "ALL" ? {} : { status: status ?? { in: OPEN } }), ...(kind ? { kind } : {}) };
  const total = await prisma.verificationRequest.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / VERIFICATION_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.floor(filter.page ?? 1)), pageCount);
  const open = !status && filter.status !== "ALL";
  const items = await prisma.verificationRequest.findMany({
    where,
    orderBy: [{ createdAt: open ? "asc" : "desc" }, { id: "asc" }],
    skip: (page - 1) * VERIFICATION_PAGE_SIZE,
    take: VERIFICATION_PAGE_SIZE,
    select: { id: true, kind: true, status: true, createdAt: true, reviewedAt: true, businessName: true, user: { select: { fullName: true, email: true, userType: true, status: true } }, _count: { select: { documents: true } } },
  });
  return { items, total, page, pageCount };
}

export function countOpenVerifications() {
  return prisma.verificationRequest.count({ where: { status: { in: OPEN } } });
}

/** Everything an administrator needs to decide one request, including the account's earlier requests. */
export async function getVerificationForAdmin(actor: Actor | null, requestId: string) {
  requireAdmin(actor);
  const request = await prisma.verificationRequest.findUnique({
    where: { id: requestId },
    select: {
      ...OWNER_SELECT, userId: true, cnicHash: true, representativeRole: true, contactPhone: true,
      reviewedBy: { select: { fullName: true } },
      user: { select: { id: true, fullName: true, email: true, phone: true, city: true, userType: true, status: true, createdAt: true, candidateProfile: { select: { headline: true, skills: true, experienceYears: true } }, employerProfile: { select: { companyName: true, verified: true, employerKind: true } } } },
    },
  });
  if (!request) return null;
  const [history, sameCnic] = await Promise.all([
    prisma.verificationRequest.findMany({
      where: { userId: request.userId, id: { not: request.id } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 20,
      select: { id: true, kind: true, status: true, createdAt: true, reviewedAt: true, reviewNote: true, reviewedBy: { select: { fullName: true } } },
    }),
    // The same CNIC submitted from another account is a strong sign of a duplicate or borrowed identity.
    request.cnicHash
      ? prisma.verificationRequest.findMany({ where: { cnicHash: request.cnicHash, userId: { not: request.userId } }, distinct: ["userId"], take: 5, select: { status: true, user: { select: { fullName: true, email: true } } } })
      : [],
  ]);
  const { cnicEncrypted, cnicHash: _hash, ...rest } = request;
  void _hash;
  const cnic = decryptCnic(cnicEncrypted);
  return { ...rest, cnic: cnic ? formatCnic(cnic) : null, history, sameCnic };
}

export const VERIFICATION_DECISIONS = ["start", "approve", "reject", "revoke"] as const;

/**
 * An administrator's decision on a request.
 * - start: PENDING becomes UNDER_REVIEW, so the member can see someone has picked it up.
 * - approve: only with `confirmed`, the reviewer's statement that they did the check
 *   themselves (compared the photo with the CNIC, called the number, read the certificate).
 * - reject: needs a reason, which the member is shown; they can then send a new request.
 * - revoke: withdraws a verification that was granted, with a reason.
 */
export async function reviewVerification(actor: Actor | null, input: { requestId: string; decision: string; note: string; confirmed?: boolean }, now = new Date()) {
  requireAdmin(actor);
  const decision = VERIFICATION_DECISIONS.find((item) => item === input.decision);
  if (!decision) fail("Choose a valid review decision.");
  const note = input.note.trim();
  if (note.length > 500) fail("The note must be 500 characters or fewer.");
  if ((decision === "reject" || decision === "revoke") && note.length < 5) fail("Give the reason (at least 5 characters). The member is shown it.");
  if (decision === "approve" && !input.confirmed) fail("Confirm that you carried out the check yourself before approving. Uploaded documents alone are not a verification.");

  const result = await serializable(async (tx) => {
    const request = await tx.verificationRequest.findUnique({ where: { id: input.requestId }, select: { id: true, userId: true, kind: true, status: true, phone: true, employerKind: true, businessName: true, user: { select: { phone: true, status: true } } } });
    if (!request) fail("Verification request not found.");
    const target = { type: "VerificationRequest", id: request.id };
    const details = { userId: request.userId, kind: request.kind };

    if (decision === "start") {
      const updated = await tx.verificationRequest.updateMany({ where: { id: request.id, status: "PENDING" }, data: { status: "UNDER_REVIEW", reviewedById: actor.id } });
      if (!updated.count) fail("This request is already being reviewed or has been decided.");
      await logAdminAction(tx, actor.id, "VERIFICATION_REVIEW_STARTED", target, details);
      return { status: "UNDER_REVIEW" as const, notify: false };
    }

    if (decision === "revoke") {
      const updated = await tx.verificationRequest.updateMany({ where: { id: request.id, status: "VERIFIED" }, data: { status: "EXPIRED", reviewNote: note, reviewedById: actor.id, reviewedAt: now, expiresAt: now } });
      if (!updated.count) fail("Only a verified request can be revoked.");
      if (request.kind === "EMPLOYER") await tx.employerProfile.updateMany({ where: { userId: request.userId }, data: { verified: false } });
      await logAdminAction(tx, actor.id, "VERIFICATION_REVOKED", target, { ...details, note });
      return { status: "EXPIRED" as const, notify: true };
    }

    if (decision === "approve") {
      if (request.user.status !== "ACTIVE") fail("This account is not active. Reactivate it before approving a verification.");
      if (request.kind === "MOBILE" && request.user.phone !== request.phone) fail("The member changed their mobile number after sending this request. Reject it and ask them to send a new one.");
      const expiresAt = request.kind === "SKILL" || request.kind === "EXPERIENCE" ? addDays(now, SKILL_VERIFICATION_DAYS) : null;
      const updated = await tx.verificationRequest.updateMany({ where: { id: request.id, status: { in: OPEN } }, data: { status: "VERIFIED", reviewedById: actor.id, reviewedAt: now, reviewNote: note || null, expiresAt } });
      if (!updated.count) fail("This request has already been decided.");
      if (request.kind === "EMPLOYER") {
        // The badge belongs to the name that was checked, so the profile takes that name.
        const businessName = request.businessName?.trim();
        await tx.employerProfile.updateMany({ where: { userId: request.userId }, data: { verified: true, ...(request.employerKind ? { employerKind: request.employerKind } : {}), ...(businessName ? { companyName: businessName } : {}) } });
        if (businessName) await tx.user.update({ where: { id: request.userId }, data: { businessName } });
      }
      await logAdminAction(tx, actor.id, "VERIFICATION_APPROVED", target, details);
      return { status: "VERIFIED" as const, notify: true };
    }

    const updated = await tx.verificationRequest.updateMany({ where: { id: request.id, status: { in: OPEN } }, data: { status: "REJECTED", reviewedById: actor.id, reviewedAt: now, reviewNote: note } });
    if (!updated.count) fail("This request has already been decided.");
    await logAdminAction(tx, actor.id, "VERIFICATION_REJECTED", target, { ...details, note });
    return { status: "REJECTED" as const, notify: true };
  }, "This request changed while you were reviewing it. Refresh and try again.");

  if (result.notify) await announceDecision(input.requestId);
  return result.status;
}

async function announceDecision(requestId: string) {
  try {
    const request = await prisma.verificationRequest.findUnique({ where: { id: requestId }, select: { userId: true, kind: true, status: true, reviewNote: true } });
    if (!request) return;
    const name = verificationKindLabels[request.kind].name.toLowerCase();
    const approved = request.status === "VERIFIED";
    await createNotification(prisma, {
      userId: request.userId,
      kind: "VERIFICATION",
      title: approved ? `Your ${name} verification was approved` : request.status === "REJECTED" ? `Your ${name} verification was not approved` : `Your ${name} verification was withdrawn`,
      body: approved ? "The check is now shown on your profile." : `Reason: ${request.reviewNote ?? "not given"}. You can send a new request at any time.`,
      href: "/verification",
    });
    await notifyVerificationReviewed(requestId);
  } catch (error) {
    console.error("[verification] could not announce the decision", error);
  }
}

/**
 * Called when a member changes the mobile number on their account: a check of the old
 * number says nothing about the new one, so it lapses and an open request is closed.
 */
export async function expireMobileVerification(userId: string, now = new Date()) {
  await prisma.verificationRequest.updateMany({ where: { userId, kind: "MOBILE", status: "VERIFIED" }, data: { status: "EXPIRED", expiresAt: now, reviewNote: "The mobile number on the account was changed." } });
  await prisma.verificationRequest.deleteMany({ where: { userId, kind: "MOBILE", status: "PENDING" } });
}

/** Called when a verified employer renames the business: the check was of the old name. */
export async function expireEmployerVerification(tx: Prisma.TransactionClient, userId: string, now = new Date()) {
  await tx.verificationRequest.updateMany({ where: { userId, kind: "EMPLOYER", status: "VERIFIED" }, data: { status: "EXPIRED", expiresAt: now, reviewNote: "The business name on the account was changed." } });
  await tx.employerProfile.updateMany({ where: { userId }, data: { verified: false } });
}

/** Daily: marks verifications whose date has passed. Reads already treat them as expired by date. */
export async function expireVerifications(now = new Date()) {
  const expired = await prisma.verificationRequest.updateMany({ where: { status: "VERIFIED", expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
  return expired.count;
}

/**
 * Daily: deletes the uploaded files and the stored CNIC number of requests decided more
 * than the retention period ago. The decision itself, and the keyed hash used to spot the
 * same CNIC on another account, are kept.
 */
export async function purgeVerificationDocuments(now = new Date()) {
  const cutoff = addDays(now, -verificationRetentionDays());
  const due = await prisma.verificationRequest.findMany({
    where: { status: { in: ["VERIFIED", "REJECTED", "EXPIRED"] }, documentsPurgedAt: null, reviewedAt: { lt: cutoff } },
    select: { id: true },
    take: 500,
  });
  for (const request of due) {
    await prisma.$transaction([
      prisma.verificationDocument.deleteMany({ where: { requestId: request.id } }),
      prisma.verificationRequest.update({ where: { id: request.id }, data: { cnicEncrypted: null, documentsPurgedAt: now } }),
    ]);
  }
  return due.length;
}
