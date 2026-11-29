"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { createJobAlert, deleteJobAlert, unsubscribeFromJobAlerts } from "@/lib/services/alerts";

export async function createAlert(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await createJobAlert(await getCurrentUser(), {
      keyword: text(formData, "keyword"),
      category: text(formData, "category"),
      city: text(formData, "city"),
    });
    revalidatePath("/alerts");
    return "Alert saved. We will email you when new matching jobs are posted, at most once a day.";
  });
}

export async function deleteAlert(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteJobAlert(await getCurrentUser(), text(formData, "alertId"));
    revalidatePath("/alerts");
    return "Alert removed.";
  });
}

/** Pressed on the page behind the "stop these emails" link. Works without signing in. */
export async function unsubscribeAlerts(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    await unsubscribeFromJobAlerts(text(formData, "token"));
    revalidatePath("/alerts");
  });
  if (result?.error) return result;
  redirect("/alerts/unsubscribe?done=1");
}
