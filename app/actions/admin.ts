"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { reviewMembershipRequest, setAccountStatus } from "@/lib/services/memberships";
import { removeJobAsAdmin, resolveMessageReport } from "@/lib/services/moderation";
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

export async function removeJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const jobId = text(formData, "jobId");
    await removeJobAsAdmin(await adminActor(), { jobId, reason: text(formData, "reason") });
    revalidatePath("/admin");
    revalidatePath("/admin/jobs");
    revalidatePath("/jobs");
    revalidatePath(`/jobs/${jobId}`);
    return "Listing removed. The employer has been notified.";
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
    return decision === "approve" ? "Membership activated for 30 days." : "Membership request rejected.";
  });
}

export async function reviewMessageReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { decision, applicationId } = await resolveMessageReport(await adminActor(), {
      reportId: text(formData, "reportId"),
      decision: text(formData, "decision"),
      note: text(formData, "note"),
    });
    revalidatePath("/admin");
    revalidatePath("/admin/reports");
    revalidatePath(`/applications/${applicationId}`);
    return decision === "remove" ? "Message removed. Neither participant can see it any more." : "Report dismissed. The message was left in place.";
  });
}
