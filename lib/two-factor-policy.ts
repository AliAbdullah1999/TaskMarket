/**
 * Whether administrators must use two-step sign-in. Kept apart from the service so
 * lib/auth.ts can use it without importing the sign-in code paths.
 */
export function adminTwoFactorRequired() {
  return process.env.REQUIRE_ADMIN_TWO_FACTOR === "true";
}

/** True for an administrator who still has to set up two-step sign-in while it is required. */
export function adminNeedsTwoFactorSetup(user: { userType: string; totpEnabledAt: Date | null }) {
  return user.userType === "ADMIN" && adminTwoFactorRequired() && !user.totpEnabledAt;
}
