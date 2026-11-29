"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { CV_MAX_BYTES, deleteCandidateCv, saveCandidateCv } from "@/lib/services/cv";

export async function uploadCv(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const file = formData.get("cv");
    if (!(file instanceof File) || !file.size) fail("Choose a PDF file to upload.");
    // Checked before the file is read into memory; the service checks the real length again.
    if (file.size > CV_MAX_BYTES) fail("Your CV must be 2 MB or smaller.");
    const saved = await saveCandidateCv(await getCurrentUser(), { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    revalidatePath("/profile");
    return `${saved.fileName} uploaded. You can include it when you apply for a job.`;
  });
}

export async function removeCv(): Promise<ActionState> {
  return runAction(async () => {
    await deleteCandidateCv(await getCurrentUser());
    revalidatePath("/profile");
    return "Your CV was removed. Employers you applied to can no longer download it.";
  });
}
