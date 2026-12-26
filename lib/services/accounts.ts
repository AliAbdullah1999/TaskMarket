import { CITIES, WORK_TYPES } from "../constants";
import { prisma } from "../db";
import { fail } from "../errors";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "../password";
import { checkPassword } from "../password-rules";
import {
  RATE_LIMITS,
  consumeRateLimit,
  enforceRateLimit,
  rateLimitKey,
  resetRateLimit,
  tooManyAttempts,
} from "../rate-limit";
import { assertPlainName, assertSingleLine } from "../text";
import { isUniqueViolation } from "../transactions";
import type { Actor } from "./jobs";
import { accountIdsSharingPassword, isLinkRole, linkRoleLabels } from "./linked-accounts";
import { refreshCompleteness } from "./freshness";
import { expireMobileVerification } from "./verification";

export const PHONE_PATTERN = /^(\+92|0)3\d{9}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizePhone(value: string) {
  return value.replace(/[\s-]/g, "");
}

export function validatePassword(password: string, context: { email?: string } = {}) {
  const check = checkPassword(password, context.email);
  if (!check.longEnough || !check.hasLetter || !check.hasNumber) fail("Password must be 8–128 characters and include a letter and a number.");
  if (check.common) fail("That password is too common and easy to guess. Please choose a different one.");
  if (check.containsEmail) fail("Your password should not contain your email address.");
}

export function validateName(fullName: string) {
  if (fullName.length < 2 || fullName.length > 100) fail("Please enter your full name (2–100 characters).");
  assertPlainName(fullName, "Your name");
}

const SIGNUP_ROLES = ["CANDIDATE", "EMPLOYER"] as const;

export type RegistrationInput = {
  fullName: string;
  email: string;
  phone: string;
  /** Workers only: "DAILY_WAGE" or "SALARIED". Left out, a worker is registered as daily-wage. */
  workType?: string;
  city: string;
  password: string;
  userType: string;
  businessName: string;
  /** The user ticked the Terms of Service and Privacy Policy box. */
  acceptTerms: boolean;
  /** Network address of the request. Used only for rate limiting. */
  ip?: string;
};

/**
 * Creates a candidate or employer account. The role is whitelisted here, so a
 * crafted request can never register an ADMIN account.
 */
export async function registerUser(input: RegistrationInput) {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const phone = normalizePhone(input.phone.trim());
  const city = input.city.trim();
  const userType = SIGNUP_ROLES.find((role) => role === input.userType);
  if (!userType) fail("Choose whether you are joining as a candidate or employer.");
  const businessName = userType === "EMPLOYER" ? input.businessName.trim() : "";

  // Workers say which kind of work they are available for. It decides who can find them and the unlock fee.
  const workType = input.workType === undefined ? "DAILY_WAGE" : WORK_TYPES.find((item) => item === input.workType);
  if (userType === "CANDIDATE" && !workType) fail("Choose the kind of work you are looking for: daily-wage or salaried.");

  validateName(fullName);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) fail("Please enter a valid email address.");
  if (!(CITIES as readonly string[]).includes(city)) fail("Choose your city.");
  if (userType === "CANDIDATE" && !phone) fail("Enter your mobile number. Employers who select you will use it to contact you.");
  if (phone && !PHONE_PATTERN.test(phone)) fail("Enter a Pakistani mobile number like 03001234567.");
  if (userType === "EMPLOYER" && (businessName.length < 2 || businessName.length > 120)) {
    fail("Enter your company name (2–120 characters).");
  }
  assertSingleLine(businessName, "Company name");
  if (!input.acceptTerms) fail("Please accept the Terms of Service and Privacy Policy to create an account.");
  if (input.ip) await enforceRateLimit(rateLimitKey("signup:ip", input.ip), RATE_LIMITS.signupPerIp);

  // An address that already has the other kind of account may add this one, but only
  // with that account's password: otherwise anyone could attach an account to your email.
  const existing = await prisma.user.findMany({ where: { email }, select: { userType: true, passwordHash: true, emailVerifiedAt: true, status: true } });
  let passwordHash: string;
  let emailVerifiedAt: Date | null = null;
  if (existing.length) {
    const [first] = existing;
    const linkable = existing.length === 1 && isLinkRole(first.userType) && first.userType !== userType && first.status !== "SUSPENDED" && first.status !== "BANNED";
    if (!linkable || !isLinkRole(first.userType)) fail("An account with this email already exists. Log in instead.");
    // Counted like a sign-in attempt, so this form cannot be used to guess the password.
    const attempt = await consumeRateLimit(rateLimitKey("login:account", email), RATE_LIMITS.loginPerAccount);
    if (!attempt.allowed) tooManyAttempts(attempt.retryAfterSeconds);
    if (!(await verifyPassword(input.password, first.passwordHash))) {
      fail(`This email already has ${first.userType === "EMPLOYER" ? "an employer" : "a candidate"} account. To add ${userType === "EMPLOYER" ? "an employer" : "a candidate"} account to it, enter the password you use for your ${linkRoleLabels[first.userType]} account.`);
    }
    await resetRateLimit(rateLimitKey("login:account", email));
    passwordHash = first.passwordHash;
    emailVerifiedAt = first.emailVerifiedAt;
  } else {
    validatePassword(input.password, { email });
    passwordHash = await hashPassword(input.password);
  }

  try {
    return await prisma.user.create({
      data: {
        fullName,
        email,
        phone: phone || null,
        city,
        userType,
        businessName: businessName || null,
        passwordHash,
        emailVerifiedAt,
        lastSignInAt: new Date(),
        termsAcceptedAt: new Date(),
        candidateProfile: userType === "CANDIDATE" ? { create: { skills: [], isPublic: true, workType: workType ?? "DAILY_WAGE" } } : undefined,
        employerProfile: userType === "EMPLOYER" ? { create: { companyName: businessName } } : undefined,
      },
      select: { id: true, userType: true, sessionVersion: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) fail("An account with this email already exists. Log in instead.");
    throw error;
  }
}

// Compared against when the email is unknown, so response time does not reveal which emails exist.
let dummyHash: Promise<string> | undefined;

/**
 * Verifies credentials and account status.
 * - Every credential failure returns the same message, and unknown emails cost the
 *   same time as wrong passwords, so the form does not reveal which emails exist.
 * - Five wrong passwords lock sign-in for that account for 15 minutes. Each
 *   network address is also limited, which blunts password spraying.
 * - The attempt is counted in one atomic statement BEFORE the password is checked,
 *   so a burst of parallel guesses cannot all slip in under the limit. A correct
 *   password clears the counter.
 */
export async function authenticate(emailInput: string, password: string, context: { ip?: string } = {}) {
  const email = emailInput.trim().toLowerCase();
  if (!email || !password || email.length > 254 || password.length > 128) fail("Incorrect email or password.");

  if (context.ip) await enforceRateLimit(rateLimitKey("login:ip", context.ip), RATE_LIMITS.loginPerIp);
  const accountKey = rateLimitKey("login:account", email);
  // Counted for unknown emails too, so lockout behaviour does not reveal which accounts exist.
  const attempt = await consumeRateLimit(accountKey, RATE_LIMITS.loginPerAccount);
  if (!attempt.allowed) tooManyAttempts(attempt.retryAfterSeconds);

  // An email can hold a candidate and an employer account; they share one password.
  const accounts = await prisma.user.findMany({
    where: { email },
    select: { id: true, passwordHash: true, status: true, sessionVersion: true, totpEnabledAt: true, lastSignInAt: true },
  });
  const matching: typeof accounts = [];
  for (const account of accounts) {
    if (await verifyPassword(password, account.passwordHash)) matching.push(account);
  }
  if (!accounts.length) {
    dummyHash ??= hashPassword("connect-hr-timing-equaliser-1");
    await verifyPassword(password, await dummyHash);
  }
  if (!matching.length) fail("Incorrect email or password.");
  // The account used most recently opens; the other is one click away in the account menu.
  const open = matching
    .filter((account) => account.status !== "SUSPENDED" && account.status !== "BANNED")
    .sort((a, b) => (b.lastSignInAt?.getTime() ?? 0) - (a.lastSignInAt?.getTime() ?? 0));
  const user = open[0];
  if (!user) fail("This account has been suspended. Contact support for help.");
  await resetRateLimit(accountKey);
  await prisma.user.update({ where: { id: user.id }, data: { lastSignInAt: new Date() } });
  // Hashes made with older, cheaper settings are upgraded now, while the password is in hand.
  if (passwordNeedsRehash(user.passwordHash)) {
    await prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash: await hashPassword(password) },
    });
  }
  /** When twoFactor is true the caller must NOT create a session until verifyTwoFactorSignIn succeeds. */
  return { id: user.id, sessionVersion: user.sessionVersion, twoFactor: Boolean(user.totpEnabledAt) };
}

/** Updates the signed-in user's own account details. The user id always comes from the session. */
export async function updateAccountDetails(actor: Actor | null, input: { fullName: string; city: string; phone: string }) {
  if (!actor) fail("Please log in to continue.");
  const fullName = input.fullName.trim();
  const city = input.city.trim();
  const phone = normalizePhone(input.phone.trim());
  validateName(fullName);
  if (!(CITIES as readonly string[]).includes(city)) fail("Choose your city.");
  if (actor.userType === "CANDIDATE" && !phone) fail("Enter your mobile number. Employers who select you will use it to contact you.");
  if (phone && !PHONE_PATTERN.test(phone)) fail("Enter a Pakistani mobile number like 03001234567.");
  const before = await prisma.user.findUnique({ where: { id: actor.id }, select: { phone: true } });
  await prisma.user.update({ where: { id: actor.id }, data: { fullName, city, phone: phone || null } });
  if (actor.userType === "CANDIDATE") {
    // A check of the old number says nothing about the new one.
    if ((before?.phone ?? null) !== (phone || null)) await expireMobileVerification(actor.id);
    await refreshCompleteness(actor.id);
  }
}

/**
 * Changes the password and signs out every other device by bumping the session
 * version. Returns the new version so the caller can keep this device signed in.
 */
export async function changePassword(actor: Actor | null, input: { currentPassword: string; newPassword: string }) {
  if (!actor) fail("Please log in to continue.");
  await enforceRateLimit(rateLimitKey("password-change", actor.id), RATE_LIMITS.passwordChange);
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { id: true, userType: true, passwordHash: true, email: true } });
  if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) fail("Your current password is incorrect.");
  validatePassword(input.newPassword, { email: user.email });
  if (input.currentPassword === input.newPassword) fail("Choose a new password that is different from your current one.");
  const passwordHash = await hashPassword(input.newPassword);
  // Unused reset links are revoked too: a link sitting in an inbox must not outlive a password change.
  // A linked candidate or employer account shares the password, so it changes (and is signed out) too.
  const ids = await accountIdsSharingPassword(user);
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId: { in: ids }, purpose: "PASSWORD_RESET" } }),
    prisma.user.updateMany({ where: { id: { in: ids } }, data: { passwordHash, sessionVersion: { increment: 1 } } }),
  ]);
  const updated = await prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { sessionVersion: true } });
  return updated.sessionVersion;
}

/** Invalidates every session for the account, on every device. */
export async function signOutEverywhere(actor: Actor | null) {
  if (!actor) fail("Please log in to continue.");
  await prisma.user.update({ where: { id: actor.id }, data: { sessionVersion: { increment: 1 } } });
}

/** Everything the platform stores about the signed-in user, for a data-access request. */
export async function exportAccountData(actor: Actor | null) {
  if (!actor) fail("Please log in to continue.");
  const account = await prisma.user.findUnique({
    where: { id: actor.id },
    select: {
      fullName: true,
      email: true,
      phone: true,
      city: true,
      userType: true,
      businessName: true,
      status: true,
      createdAt: true,
      termsAcceptedAt: true,
      emailVerifiedAt: true,
      candidateProfile: {
        select: {
          headline: true, summary: true, skills: true, experienceYears: true, isPublic: true, updatedAt: true,
          availability: true, availableFrom: true, availabilityExpiresAt: true, urgentAvailable: true,
          preferredHours: true, preferredShifts: true, preferredCities: true, maxTravelKm: true, willingToRelocate: true,
          expectedDailyWage: true, expectedHourlyRate: true, minimumTaskCharge: true, expectedMonthlySalary: true,
          employmentStatus: true, noticePeriodDays: true, preferredEmploymentType: true,
          education: true, languages: true, certifications: true, completeness: true, lastConfirmedAt: true,
        },
      },
      // The CV file itself is downloaded from the profile page; the export lists what is stored.
      candidateCv: { select: { fileName: true, sizeBytes: true, updatedAt: true } },
      jobAlerts: { orderBy: { createdAt: "asc" }, select: { keyword: true, category: true, city: true, createdAt: true } },
      // Like the CV, the files themselves are downloaded from the profile page.
      candidateDocuments: { orderBy: { createdAt: "asc" }, select: { label: true, description: true, category: true, trade: true, visibility: true, fileName: true, sizeBytes: true, createdAt: true } },
      // What was asked to be verified and what was decided. The uploaded identity documents and the
      // CNIC number are deleted after review (see the retention policy) and are not repeated here.
      verificationRequests: {
        orderBy: { createdAt: "asc" },
        select: { kind: true, status: true, statement: true, businessName: true, registrationNumber: true, representativeName: true, representativeRole: true, contactPhone: true, reviewNote: true, reviewedAt: true, expiresAt: true, createdAt: true },
      },
      // An employer's own records about workers. Empty for worker accounts: what an employer
      // saved or wrote about a worker is never part of the worker's export.
      candidateFolders: { orderBy: { createdAt: "asc" }, select: { name: true, createdAt: true } },
      savedCandidates: {
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, folder: { select: { name: true } }, candidate: { select: { candidateProfile: { select: { headline: true } } } } },
      },
      employerNotes: {
        orderBy: { createdAt: "asc" },
        select: { body: true, createdAt: true, candidate: { select: { candidateProfile: { select: { headline: true } } } } },
      },
      savedSearches: { orderBy: { createdAt: "asc" }, select: { name: true, query: true, frequency: true, emailEnabled: true, createdAt: true } },
      notifications: { orderBy: { createdAt: "desc" }, take: 200, select: { kind: true, title: true, body: true, readAt: true, createdAt: true } },
      // Reports this account filed. Reports about this account are administrators' records.
      abuseReportsFiled: { orderBy: { createdAt: "desc" }, select: { category: true, details: true, status: true, createdAt: true } },
      employerProfile: { select: { companyName: true, website: true, industry: true, description: true, employerKind: true, verified: true, updatedAt: true } },
      applications: {
        orderBy: { createdAt: "desc" },
        select: {
          status: true,
          coverLetter: true,
          cvShared: true,
          createdAt: true,
          updatedAt: true,
          job: { select: { title: true, city: true } },
          // The candidate's own answers. The employer's knockout rules are not the candidate's data.
          answers: { orderBy: { question: { position: "asc" } }, select: { text: true, choices: true, question: { select: { prompt: true } } } },
        },
      },
      postedJobs: {
        orderBy: { createdAt: "desc" },
        select: {
          title: true,
          description: true,
          requirements: true,
          category: true,
          city: true,
          status: true,
          createdAt: true,
          expiresAt: true,
          questions: {
            orderBy: { position: "asc" },
            select: { type: true, prompt: true, required: true, options: true, knockoutAction: true, acceptedAnswers: true },
          },
        },
      },
      // An employer's own records about applicants. Never part of a candidate's export:
      // these relations are empty for candidate accounts.
      applicationNotes: {
        orderBy: { createdAt: "desc" },
        select: {
          body: true,
          createdAt: true,
          application: { select: { job: { select: { title: true } }, candidate: { select: { fullName: true } } } },
        },
      },
      reviewedApps: {
        where: { employerRating: { not: null } },
        orderBy: { createdAt: "desc" },
        select: { employerRating: true, job: { select: { title: true } }, candidate: { select: { fullName: true } } },
      },
      // Messages this account wrote. The other side's messages belong to their export.
      messagesSent: {
        orderBy: { createdAt: "desc" },
        select: { body: true, createdAt: true, application: { select: { job: { select: { title: true } } } } },
      },
      invitationsReceived: {
        orderBy: { createdAt: "desc" },
        select: { message: true, createdAt: true, job: { select: { title: true, city: true } } },
      },
      invitationsSent: {
        orderBy: { createdAt: "desc" },
        select: { message: true, createdAt: true, job: { select: { title: true } } },
      },
      subscriptions: {
        orderBy: { createdAt: "desc" },
        select: { plan: true, status: true, amount: true, requestedReference: true, paymentReference: true, currentPeriodStart: true, currentPeriodEnd: true, createdAt: true },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: { plan: true, amount: true, provider: true, providerRef: true, status: true, paidAt: true, createdAt: true },
      },
    },
  });
  if (!account) fail("Account not found.");
  return { exportedAt: new Date().toISOString(), account };
}

/**
 * Permanently deletes the signed-in user's account and the data that belongs to
 * it (profile, applications, invitations, job listings, membership records). Requires the
 * current password, so a hijacked session alone cannot destroy an account.
 */
export async function deleteAccount(actor: Actor | null, input: { password: string; confirmation: string }) {
  if (!actor) fail("Please log in to continue.");
  if (actor.userType === "ADMIN") fail("Administrator accounts cannot be deleted from account settings.");
  await enforceRateLimit(rateLimitKey("account-delete", actor.id), RATE_LIMITS.accountDeletion);
  if (input.confirmation.trim().toUpperCase() !== "DELETE") fail("Type DELETE to confirm.");
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { passwordHash: true } });
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) fail("Your password is incorrect.");
  await prisma.user.delete({ where: { id: actor.id } });
}
