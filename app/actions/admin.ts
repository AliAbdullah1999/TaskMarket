"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { reviewMembershipRequest, setAccountStatus } from "@/lib/services/memberships";
import { reviewUnlockRequest } from "@/lib/services/unlocks";
import { adminNeedsTwoFactorSetup } from "@/lib/two-factor-policy";

/** The signed-in user for an admin action. The services still check the ADMIN role themselves. */
async function adminActor() {
  const user = await getCurrentUser();
  if (user && adminNeedsTwoFactorSetup(user)) fail("Set up two-step sign-in in Account settings before using the admin console.");
  return user;
}

export async function setUserStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const status = await setAccountStatus(await adminActor(), {
      userId: text(formData, "userId"),
      status: text(formData, "status"),
    });
    revalidatePath("/admin");
    revalidatePath("/admin/accounts");
    return status === "SUSPENDED" ? "Account suspended. The user is signed out immediately." : "Account reactivated.";
  });
}

export async function reviewSubscription(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const decision = text(formData, "decision");
    await reviewMembershipRequest(await adminActor(), {
      subscriptionId: text(formData, "subscriptionId"),
      decision,
      paymentReference: text(formData, "paymentReference"),
      note: text(formData, "note"),
    });
    revalidatePath("/admin");
    revalidatePath("/admin/memberships");
    revalidatePath("/pricing");
    revalidatePath("/dashboard");
    return decision === "approve" ? "Plan activated for one year." : "Membership request rejected.";
  });
}

/** Approve or reject a contact unlock paid for by bank transfer. */
export async function reviewUnlock(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const decision = text(formData, "decision");
    await reviewUnlockRequest(await adminActor(), {
      unlockId: text(formData, "unlockId"),
      decision,
      paymentReference: text(formData, "paymentReference"),
      note: text(formData, "note"),
    });
    revalidatePath("/admin");
    revalidatePath("/admin/unlocks");
    revalidatePath("/contacts");
    revalidatePath("/candidates");
    return decision === "approve" ? "Contact details unlocked for the employer." : "Unlock request rejected.";
  });
}
