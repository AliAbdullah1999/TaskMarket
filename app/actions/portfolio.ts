"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { CV_MAX_BYTES } from "@/lib/services/cv";
import { deleteCandidateDocument, moveCandidateDocument, saveCandidateDocument, updateCandidateDocument } from "@/lib/services/documents";

function revalidatePortfolio() {
  revalidatePath("/portfolio");
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  revalidatePath("/candidates");
}

function details(formData: FormData) {
  return {
    label: text(formData, "label"),
    description: text(formData, "description"),
    category: text(formData, "category"),
    trade: text(formData, "trade"),
    visibility: text(formData, "visibility"),
  };
}

export async function uploadPortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const file = formData.get("file");
    if (!(file instanceof File) || !file.size) fail("Choose a PDF or a photograph to upload.");
    // Checked before the file is read into memory; the service checks the real length and content again.
    if (file.size > CV_MAX_BYTES) fail("Each file must be 2 MB or smaller.");
    const saved = await saveCandidateDocument(await getCurrentUser(), { ...details(formData), fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    revalidatePortfolio();
    return `“${saved.label}” added to your portfolio.`;
  });
}

export async function updatePortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await updateCandidateDocument(await getCurrentUser(), { documentId: text(formData, "documentId"), ...details(formData) });
    revalidatePortfolio();
    return "Saved.";
  });
}

export async function movePortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await moveCandidateDocument(await getCurrentUser(), { documentId: text(formData, "documentId"), direction: text(formData, "direction") });
    revalidatePortfolio();
  });
}

export async function removePortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await deleteCandidateDocument(await getCurrentUser(), { documentId: text(formData, "documentId") });
    revalidatePortfolio();
    return "Removed. Nobody can open it any more.";
  });
}
