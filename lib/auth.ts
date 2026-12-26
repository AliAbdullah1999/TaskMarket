import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { UserType } from "@prisma/client";
import { prisma } from "./db";
import { secretKey } from "./secrets";
import { adminNeedsTwoFactorSetup } from "./two-factor-policy";

const SESSION_COOKIE = "tm_session";
const SESSION_DAYS = 14;
/** Holds a password-verified sign-in while the member enters their two-step code. It is NOT a session. */
const PENDING_COOKIE = "tm_signin";
const PENDING_MINUTES = 10;

/** v is the user's sessionVersion when the session was issued; a mismatch means it was revoked. */
type SessionPayload = { uid: string; exp: number; v?: number };

function sign(data: string) {
  return createHmac("sha256", secretKey("SESSION_SECRET")).update(data).digest("base64url");
}

/** Signed with a different input than sessions, so one kind of token can never be passed off as the other. */
function signPending(data: string) {
  return createHmac("sha256", secretKey("SESSION_SECRET")).update(`pending-sign-in:${data}`).digest("base64url");
}

type PendingSignIn = { uid: string; exp: number; next: string };

/** After a correct password on an account with two-step sign-in: remember who is signing in, briefly. */
export async function createPendingSignIn(userId: string, next: string) {
  const expires = new Date(Date.now() + PENDING_MINUTES * 60 * 1000);
  const data = Buffer.from(JSON.stringify({ uid: userId, exp: expires.getTime(), next } satisfies PendingSignIn)).toString("base64url");
  const cookieStore = await cookies();
  cookieStore.set(PENDING_COOKIE, `${data}.${signPending(data)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function readPendingSignIn(): Promise<PendingSignIn | null> {
  const cookieStore = await cookies();
  const [data, signature] = (cookieStore.get(PENDING_COOKIE)?.value ?? "").split(".");
  if (!data || !signature) return null;
  const expected = Buffer.from(signPending(data));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as PendingSignIn;
    return typeof payload.uid === "string" && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export async function clearPendingSignIn() {
  const cookieStore = await cookies();
  cookieStore.delete(PENDING_COOKIE);
}

function encodeSession(payload: SessionPayload) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

function decodeSession(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [data, signature] = token.split(".");
  if (!data || !signature) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as SessionPayload;
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export async function createSession(userId: string, sessionVersion = 0) {
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, encodeSession({ uid: userId, exp: expires.getTime(), v: sessionVersion }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/** The signed-in user (deduplicated per request), or null. */
export const getCurrentUser = cache(async () => {
  const cookieStore = await cookies();
  const session = decodeSession(cookieStore.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.uid },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      city: true,
      userType: true,
      businessName: true,
      status: true,
      sessionVersion: true,
      emailVerifiedAt: true,
      totpEnabledAt: true,
      lastActiveAt: true,
    },
  });
  if (!user || user.status === "SUSPENDED" || user.status === "BANNED") return null;
  // Password changes and "sign out everywhere" bump the version, revoking older sessions.
  if ((session.v ?? 0) !== user.sessionVersion) return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** For pages: redirects to login (or the dashboard when the role does not match). */
export async function requireUser(roles?: UserType[]) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.userType)) redirect("/dashboard");
  // With REQUIRE_ADMIN_TWO_FACTOR=true, the admin console stays closed until two-step sign-in is set up.
  if (roles?.includes("ADMIN") && adminNeedsTwoFactorSetup(user)) redirect("/account?two-step=required");
  return user;
}
