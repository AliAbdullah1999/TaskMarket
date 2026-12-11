"use server";

import { revalidatePath } from "next/cache";
import { type ActionState, int, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import {
  acceptInterviewSlot,
  cancelInterview,
  completeInterview,
  proposeInterview,
  proposeOtherTimes,
} from "@/lib/services/interviews";
import { reportMessage, sendMessage } from "@/lib/services/messages";

function refresh(applicationId: string) {
  revalidatePath(`/applications/${applicationId}`);
  revalidatePath("/applications");
}

function slots(formData: FormData) {
  return formData.getAll("slots").filter((value): value is string => typeof value === "string");
}

export async function sendThreadMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const applicationId = text(formData, "applicationId");
    await sendMessage(await getCurrentUser(), { applicationId, body: text(formData, "body") });
    refresh(applicationId);
  });
}

export async function proposeInterviewAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await proposeInterview(await getCurrentUser(), {
      applicationId: text(formData, "applicationId"),
      slots: slots(formData),
      mode: text(formData, "mode"),
      durationMinutes: int(formData, "durationMinutes"),
      location: text(formData, "location"),
      note: text(formData, "note"),
    });
    refresh(applicationId);
    return "Interview proposed. The candidate has been emailed.";
  });
}

export async function proposeOtherTimesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await proposeOtherTimes(await getCurrentUser(), { interviewId: text(formData, "interviewId"), slots: slots(formData) });
    refresh(applicationId);
    return "New times sent.";
  });
}

export async function acceptSlotAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await acceptInterviewSlot(await getCurrentUser(), { interviewId: text(formData, "interviewId"), slotId: text(formData, "slotId") });
    refresh(applicationId);
    return "Interview confirmed. You have both been emailed the details.";
  });
}

export async function cancelInterviewAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await cancelInterview(await getCurrentUser(), { interviewId: text(formData, "interviewId"), reason: text(formData, "reason") });
    refresh(applicationId);
    return "Interview cancelled.";
  });
}

export async function completeInterviewAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await completeInterview(await getCurrentUser(), { interviewId: text(formData, "interviewId") });
    refresh(applicationId);
    return "Interview marked as completed.";
  });
}

export async function reportThreadMessage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { applicationId } = await reportMessage(await getCurrentUser(), { messageId: text(formData, "messageId"), reason: text(formData, "reason") });
    refresh(applicationId);
    revalidatePath("/admin");
    return "Report sent. Our team will review this message.";
  });
}
