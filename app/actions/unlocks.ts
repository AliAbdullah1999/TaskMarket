"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { cancelUnlockRequest, replaceWorker, requestUnlockByTransfer, startUnlockCheckout } from "@/lib/services/unlocks";

function revalidateUnlockViews(profileId?: string) {
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
  revalidatePath("/admin", "layout");
  if (profileId) revalidatePath(`/candidates/${profileId}`);
}

/** Opens the payment provider's page for the service fee. The amount is decided on the server. */
export async function payUnlock(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let url = "";
  const result = await runAction(async () => {
    url = (await startUnlockCheckout(await getCurrentUser(), { profileId: text(formData, "profileId") })).url;
  });
  if (result?.error) return result;
  redirect(url);
}

export async function requestUnlock(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    await requestUnlockByTransfer(await getCurrentUser(), { profileId, reference: text(formData, "reference") });
    revalidateUnlockViews(profileId);
    return "Request submitted. The contact details appear as soon as our team confirms your payment.";
  });
}

/** Uses one of the two free replacements of a paid salaried hiring. */
export async function replaceUnlock(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    const result = await replaceWorker(await getCurrentUser(), { profileId, hiringId: text(formData, "hiringId"), reason: text(formData, "reason") });
    revalidateUnlockViews(profileId);
    return result.left ? `Replacement used. The contact details are unlocked. ${result.left} replacement left for this hiring.` : "Replacement used. The contact details are unlocked. This hiring has no replacements left.";
  });
}

export async function cancelUnlock(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await cancelUnlockRequest(await getCurrentUser(), text(formData, "unlockId"));
    revalidateUnlockViews(text(formData, "profileId") || undefined);
    return "Request cancelled.";
  });
}
