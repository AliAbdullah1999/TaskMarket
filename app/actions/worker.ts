"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { type ActionState, int, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { setAvailability } from "@/lib/services/availability";
import { confirmProfile, confirmProfileWithToken } from "@/lib/services/freshness";
import { notifyImmediateSearches, notifyImmediateSearchesForUser } from "@/lib/services/saved-searches";

function revalidateWorkerViews() {
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  revalidatePath("/candidates");
}

/** The worker says when they can work. The statement lapses by itself after the chosen number of days. */
export async function updateAvailability(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    await setAvailability(user, {
      availability: text(formData, "availability"),
      availableFrom: text(formData, "availableFrom"),
      validDays: int(formData, "validDays"),
      urgentAvailable: formData.get("urgentAvailable") === "on",
    });
    revalidateWorkerViews();
    // Employers waiting for a worker like this one are told after the response is sent.
    if (user) after(() => notifyImmediateSearchesForUser(user.id));
    return "Availability saved. Employers see it on your profile.";
  });
}

/** One click: "everything on my profile is still correct". */
export async function confirmMyProfile(): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    const { profileId } = await confirmProfile(user);
    revalidateWorkerViews();
    after(() => notifyImmediateSearches(profileId).catch((error) => console.error("[saved-search]", error)));
    return "Thank you. Your profile is confirmed as up to date.";
  });
}

/** The same confirmation from the link in a reminder email, without signing in. */
export async function confirmProfileFromEmail(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { profileId } = await confirmProfileWithToken(text(formData, "token"));
    revalidatePath("/candidates");
    after(() => notifyImmediateSearches(profileId).catch((error) => console.error("[saved-search]", error)));
    return "Thank you. Your profile is confirmed as up to date and employers will keep seeing it first.";
  });
}
