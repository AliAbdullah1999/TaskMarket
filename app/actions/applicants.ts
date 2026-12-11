"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, int, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import {
  addApplicationNote,
  bulkUpdateApplicationStatus,
  deleteApplicationNote,
  setApplicationRating,
} from "@/lib/services/applicant-review";

export async function addNote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await addApplicationNote(await getCurrentUser(), { applicationId: text(formData, "applicationId"), body: text(formData, "body") });
    revalidatePath("/applications");
    return "Note saved. Only you can see it.";
  });
}

export async function deleteNote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteApplicationNote(await getCurrentUser(), { noteId: text(formData, "noteId") });
    revalidatePath("/applications");
  });
}

/** The star buttons submit `rating` 1–5; the clear button submits it empty. */
export async function rateApplication(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await setApplicationRating(await getCurrentUser(), { applicationId: text(formData, "applicationId"), rating: int(formData, "rating") });
    revalidatePath("/applications");
  });
}

export async function bulkUpdateStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { updated, skipped } = await bulkUpdateApplicationStatus(await getCurrentUser(), {
      applicationIds: formData.getAll("applicationIds").filter((value): value is string => typeof value === "string"),
      status: text(formData, "status"),
    });
    revalidatePath("/applications");
    revalidatePath("/jobs", "layout");
    revalidatePath("/dashboard");
    const changed = `${updated} ${updated === 1 ? "applicant" : "applicants"} updated`;
    return skipped ? `${changed}. ${skipped} skipped because ${skipped === 1 ? "it was" : "they were"} already in that status or finalised.` : `${changed}.`;
  });
}
