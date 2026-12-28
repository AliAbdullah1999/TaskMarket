"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/constants";
import { createSavedSearch, deleteSavedSearch, unsubscribeSavedSearch, updateSavedSearch } from "@/lib/services/saved-searches";
import { addWorkerNote, createFolder, deleteFolder, deleteWorkerNote, moveSavedWorker, removeSavedWorker, renameFolder, saveWorker } from "@/lib/services/saved-workers";

function revalidateSaved(profileId?: string) {
  revalidatePath("/saved");
  revalidatePath("/candidates");
  revalidatePath("/dashboard");
  if (profileId) revalidatePath(`/candidates/${profileId}`);
}

export async function saveWorkerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    await saveWorker(await getCurrentUser(), { profileId, folderId: text(formData, "folderId") || undefined });
    revalidateSaved(profileId);
    return "Saved. You will find this worker under Saved workers.";
  });
}

export async function unsaveWorkerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    await removeSavedWorker(await getCurrentUser(), profileId);
    revalidateSaved(profileId);
    return "Removed from your saved workers.";
  });
}

export async function moveWorkerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    await moveSavedWorker(await getCurrentUser(), { profileId, folderId: text(formData, "folderId") || undefined });
    revalidateSaved(profileId);
    return "Moved.";
  });
}

export async function createFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await createFolder(await getCurrentUser(), { name: text(formData, "name") });
    revalidateSaved();
    return "Folder created.";
  });
}

export async function renameFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await renameFolder(await getCurrentUser(), { folderId: text(formData, "folderId"), name: text(formData, "name") });
    revalidateSaved();
    return "Folder renamed.";
  });
}

export async function deleteFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteFolder(await getCurrentUser(), text(formData, "folderId"));
    revalidateSaved();
    return "Folder deleted. The workers in it are still saved, without a folder.";
  });
}

export async function addNoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const profileId = text(formData, "profileId");
    await addWorkerNote(await getCurrentUser(), { profileId, body: text(formData, "body") });
    revalidateSaved(profileId);
    return "Note added. Only you can see it.";
  });
}

export async function deleteNoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteWorkerNote(await getCurrentUser(), text(formData, "noteId"));
    revalidateSaved(text(formData, "profileId") || undefined);
    return "Note deleted.";
  });
}

export async function createSavedSearchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await createSavedSearch(await getCurrentUser(), {
      name: text(formData, "name"),
      query: text(formData, "query"),
      frequency: text(formData, "frequency"),
      emailEnabled: formData.get("emailEnabled") === "on",
    });
    revalidatePath("/saved-searches");
    revalidatePath("/dashboard");
    return "Search saved. Manage it under Saved searches.";
  });
}

export async function updateSavedSearchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await updateSavedSearch(await getCurrentUser(), {
      searchId: text(formData, "searchId"),
      name: text(formData, "name"),
      frequency: text(formData, "frequency"),
      emailEnabled: formData.get("emailEnabled") === "on",
    });
    revalidatePath("/saved-searches");
    return "Saved search updated.";
  });
}

export async function deleteSavedSearchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteSavedSearch(await getCurrentUser(), text(formData, "searchId"));
    revalidatePath("/saved-searches");
    revalidatePath("/dashboard");
    return "Saved search deleted.";
  });
}

/** From the link in a saved-search email: turns off email for that one search, without signing in. */
export async function unsubscribeSavedSearchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await unsubscribeSavedSearch(text(formData, "token"));
    revalidatePath("/saved-searches");
    return `Done. You will not get emails for this search any more. It still appears in your notifications inside ${APP_NAME}.`;
  });
}
