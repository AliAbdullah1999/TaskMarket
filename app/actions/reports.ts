"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/services/inbox";
import { addAbuseReportNote, assignAbuseReport, resolveAbuseReport, submitAbuseReport } from "@/lib/services/moderation";
import { adminNeedsTwoFactorSetup } from "@/lib/two-factor-policy";

async function adminActor() {
  const user = await getCurrentUser();
  if (user && adminNeedsTwoFactorSetup(user)) fail("Set up two-step sign-in in Account settings before using the admin console.");
  return user;
}

export async function fileReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await submitAbuseReport(await getCurrentUser(), {
      category: text(formData, "category"),
      details: text(formData, "details"),
      unlockId: text(formData, "unlockId") || undefined,
      profileId: text(formData, "profileId") || undefined,
    });
    revalidatePath("/reports");
    revalidatePath("/admin", "layout");
    return "Report sent. Our team reviews every report by hand. The other account is not told who reported it.";
  });
}

export async function takeReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assignAbuseReport(await adminActor(), text(formData, "reportId"));
    revalidatePath("/admin", "layout");
    revalidatePath("/reports");
    return "Assigned to you and marked as being reviewed.";
  });
}

export async function noteOnReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await addAbuseReportNote(await adminActor(), { reportId: text(formData, "reportId"), body: text(formData, "body") });
    revalidatePath("/admin/account-reports");
    return "Note added.";
  });
}

export async function closeReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const result = await resolveAbuseReport(await adminActor(), {
      reportId: text(formData, "reportId"),
      decision: text(formData, "decision"),
      note: text(formData, "note"),
      suspend: formData.get("suspend") === "on",
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/reports");
    if (result.decision === "dismiss") return "Report dismissed. No change was made to the reported account.";
    return result.suspended ? "Report upheld and the account suspended." : "Report upheld. The account was not suspended.";
  });
}

export async function readNotification(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await markNotificationRead(await getCurrentUser(), text(formData, "notificationId"));
    revalidatePath("/notifications");
    revalidatePath("/", "layout");
  });
}

export async function readAllNotifications(): Promise<ActionState> {
  return runAction(async () => {
    await markAllNotificationsRead(await getCurrentUser());
    revalidatePath("/notifications");
    revalidatePath("/", "layout");
    return "All notifications marked as read.";
  });
}
