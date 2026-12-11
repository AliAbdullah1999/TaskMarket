"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { CV_MAX_BYTES } from "@/lib/services/cv";
import { deleteCandidateDocument, saveCandidateDocument } from "@/lib/services/documents";

export async function uploadDocument(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const file = formData.get("document");
    if (!(file instanceof File) || !file.size) fail("Choose a PDF file to upload.");
    // Checked before the file is read into memory; the service checks the real length again.
    if (file.size > CV_MAX_BYTES) fail("Each document must be 2 MB or smaller.");
    const saved = await saveCandidateDocument(await getCurrentUser(), {
      label: text(formData, "label"),
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    revalidatePath("/profile");
    return `${saved.label} uploaded. You can attach it when you apply for a job.`;
  });
}

export async function removeDocument(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteCandidateDocument(await getCurrentUser(), { documentId: text(formData, "documentId") });
    revalidatePath("/profile");
    return "Document removed. Employers you shared it with can no longer download it.";
  });
}
