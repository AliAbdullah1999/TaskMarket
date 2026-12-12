"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { cancelMembershipRequest, requestMembership } from "@/lib/services/memberships";
import { startCheckout } from "@/lib/services/payments";

/** Workers never pay: only employer accounts can buy a plan. */
async function employerActor() {
  const user = await getCurrentUser();
  if (user && user.userType !== "EMPLOYER") fail("Plans are for employer accounts. Workers use the platform free of charge.");
  return user;
}

function revalidateMembershipViews() {
  revalidatePath("/pricing");
  revalidatePath("/dashboard");
  revalidatePath("/admin");
}

export async function requestSubscription(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await requestMembership(await employerActor(), { plan: text(formData, "plan"), reference: text(formData, "reference") });
    revalidateMembershipViews();
    return "Request submitted. Your plan stays the same until an administrator confirms your payment.";
  });
}

/** Opens the payment provider's page for the member's plan. The price is decided on the server. */
export async function payOnline(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let url = "";
  const result = await runAction(async () => {
    url = (await startCheckout(await employerActor(), { plan: text(formData, "plan") })).url;
  });
  if (result?.error) return result;
  redirect(url);
}

export async function cancelSubscriptionRequest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await cancelMembershipRequest(await getCurrentUser(), text(formData, "subscriptionId"));
    revalidateMembershipViews();
    return "Request cancelled.";
  });
}
