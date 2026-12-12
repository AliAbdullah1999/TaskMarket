import type { UserType } from "@prisma/client";
import { prisma } from "../db";
import { fail } from "../errors";
import { verifyPassword } from "../password";
import { RATE_LIMITS, enforceRateLimit, rateLimitKey } from "../rate-limit";
import { assertSingleLine } from "../text";
import { isUniqueViolation } from "../transactions";

/**
 * One email address may hold a candidate account and an employer account. The two
 * are separate accounts (own profile, applications, jobs, membership) that belong to
 * one person and share one password. A second account is only ever created by someone
 * who proved they own the first: signed in, or by giving its password at sign-up.
 * That is what makes switching between them without a new sign-in safe.
 */
export const LINK_ROLES = ["CANDIDATE", "EMPLOYER"] as const;
export type LinkRole = (typeof LINK_ROLES)[number];

export const linkRoleLabels: Record<LinkRole, string> = { CANDIDATE: "candidate", EMPLOYER: "employer" };

export function isLinkRole(userType: UserType | string): userType is LinkRole {
  return (LINK_ROLES as readonly string[]).includes(userType);
}

export function otherLinkRole(role: LinkRole): LinkRole {
  return role === "CANDIDATE" ? "EMPLOYER" : "CANDIDATE";
}

type Owner = { id: string; email: string; userType: UserType };

/** The other account on the same email, if the person has one. */
export async function getLinkedAccount(user: Owner) {
  if (!isLinkRole(user.userType)) return null;
  return prisma.user.findUnique({
    where: { email_userType: { email: user.email, userType: otherLinkRole(user.userType) } },
    select: { id: true, userType: true, fullName: true, status: true, employerProfile: { select: { companyName: true } } },
  });
}

/** Ids of every account that shares this one's password: itself and its linked account. */
export async function accountIdsSharingPassword(user: Owner) {
  const linked = await getLinkedAccount(user);
  return linked ? [user.id, linked.id] : [user.id];
}

/**
 * Adds the other kind of account to the signed-in person's email. The password is
 * asked again because this creates something lasting from what may be a borrowed session.
 */
export async function addLinkedAccount(actor: { id: string } | null, input: { currentPassword: string; businessName: string }, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const user = await prisma.user.findUnique({ where: { id: actor.id } });
  if (!user || !isLinkRole(user.userType)) fail("A second account can only be added to a candidate or employer account.");
  const role = otherLinkRole(user.userType);
  const businessName = role === "EMPLOYER" ? input.businessName.trim() : "";
  if (role === "EMPLOYER" && (businessName.length < 2 || businessName.length > 120)) fail("Enter your company name (2–120 characters).");
  assertSingleLine(businessName, "Company name");

  await enforceRateLimit(rateLimitKey("password-change", user.id), RATE_LIMITS.passwordChange, now);
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) fail("Your current password is incorrect.");

  try {
    return await prisma.user.create({
      data: {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        city: user.city,
        userType: role,
        businessName: businessName || null,
        passwordHash: user.passwordHash,
        termsAcceptedAt: user.termsAcceptedAt ?? now,
        // Same person, same inbox: a confirmed address stays confirmed.
        emailVerifiedAt: user.emailVerifiedAt,
        lastSignInAt: now,
        candidateProfile: role === "CANDIDATE" ? { create: { skills: [], isPublic: true } } : undefined,
        employerProfile: role === "EMPLOYER" ? { create: { companyName: businessName } } : undefined,
      },
      select: { id: true, userType: true, sessionVersion: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) fail(`You already have ${role === "EMPLOYER" ? "an employer" : "a candidate"} account. Switch to it from the account menu.`);
    throw error;
  }
}

/**
 * Moves the signed-in person to their other account. When that account has two-step
 * sign-in and this one does not, the caller must ask for the code before creating a session.
 */
export async function switchToLinkedAccount(actor: { id: string } | null, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { id: true, email: true, userType: true, totpEnabledAt: true } });
  const linked = user ? await getLinkedAccount(user) : null;
  if (!user || !linked) fail("You do not have another account to switch to.");
  if (linked.status === "SUSPENDED" || linked.status === "BANNED") fail("That account has been suspended. Contact support for help.");
  const target = await prisma.user.update({
    where: { id: linked.id },
    data: { lastSignInAt: now },
    select: { id: true, sessionVersion: true, totpEnabledAt: true },
  });
  return { id: target.id, sessionVersion: target.sessionVersion, needsCode: Boolean(target.totpEnabledAt) && !user.totpEnabledAt };
}
