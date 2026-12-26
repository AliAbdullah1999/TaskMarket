"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, fail, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { CV_MAX_BYTES } from "@/lib/services/cv";
import { DOCUMENT_ROLES, type VerificationFile, reviewVerification, submitVerification, verificationKindLabels, withdrawVerification } from "@/lib/services/verification";
import { adminNeedsTwoFactorSetup } from "@/lib/two-factor-policy";

const FILE_FIELDS: Record<(typeof DOCUMENT_ROLES)[number], string> = { CNIC_FRONT: "cnicFront", CNIC_BACK: "cnicBack", SELFIE: "selfie", SUPPORTING: "supporting" };

async function readFiles(formData: FormData) {
  const files: VerificationFile[] = [];
  for (const role of DOCUMENT_ROLES) {
    for (const file of formData.getAll(FILE_FIELDS[role])) {
      if (!(file instanceof File) || !file.size) continue;
      // Checked before the file is read into memory; the service checks the real length and content again.
      if (file.size > CV_MAX_BYTES) fail("Each file must be 2 MB or smaller.");
      files.push({ role, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
  }
  return files;
}

export async function requestVerification(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const request = await submitVerification(await getCurrentUser(), {
      kind: text(formData, "kind"),
      statement: text(formData, "statement"),
      cnic: text(formData, "cnic"),
      employerKind: text(formData, "employerKind"),
      businessName: text(formData, "businessName"),
      registrationNumber: text(formData, "registrationNumber"),
      representativeName: text(formData, "representativeName"),
      representativeRole: text(formData, "representativeRole"),
      contactPhone: text(formData, "contactPhone"),
      files: await readFiles(formData),
    });
    revalidatePath("/verification");
    revalidatePath("/dashboard");
    revalidatePath("/admin", "layout");
    return `${verificationKindLabels[request.kind].name} request sent. Our team reviews it by hand; you will see the result here and in your notifications.`;
  });
}

export async function withdrawVerificationRequest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await withdrawVerification(await getCurrentUser(), text(formData, "requestId"));
    revalidatePath("/verification");
    revalidatePath("/dashboard");
    revalidatePath("/admin", "layout");
    return "Request withdrawn. The files you uploaded were deleted.";
  });
}

export async function decideVerification(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    if (user && adminNeedsTwoFactorSetup(user)) fail("Set up two-step sign-in in Account settings before using the admin console.");
    const status = await reviewVerification(user, {
      requestId: text(formData, "requestId"),
      decision: text(formData, "decision"),
      note: text(formData, "note"),
      confirmed: formData.get("confirmed") === "on",
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/verification");
    revalidatePath("/candidates");
    return { UNDER_REVIEW: "Marked as under review.", VERIFIED: "Verification approved. The member has been told.", REJECTED: "Request rejected. The member has been told the reason.", EXPIRED: "Verification withdrawn. The member has been told the reason." }[status];
  });
}
