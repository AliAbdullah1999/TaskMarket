"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, int, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { ANSWER_FIELD_PREFIX } from "@/lib/screening-rules";
import {
  reconsiderApplicationForEmployer,
  submitApplication,
  updateApplicationStatusForEmployer,
  withdrawApplication,
} from "@/lib/services/applications";
import { type JobInput, closeJobForEmployer, createJobForEmployer, updateJobForEmployer } from "@/lib/services/jobs";
import { parseQuestionsField } from "@/lib/services/screening";

function jobInput(formData: FormData): JobInput {
  return {
    title: text(formData, "title"),
    description: text(formData, "description"),
    requirements: text(formData, "requirements"),
    category: text(formData, "category"),
    city: text(formData, "city"),
    employmentType: text(formData, "employmentType"),
    workplaceType: text(formData, "workplaceType"),
    salaryMin: int(formData, "salaryMin"),
    salaryMax: int(formData, "salaryMax"),
    questions: parseQuestionsField(formData.get("questions")),
  };
}

/** Screening answers arrive as `answer.<questionId>` fields; checkboxes send several values. */
function answersInput(formData: FormData) {
  const answers: Record<string, string[]> = {};
  for (const key of new Set(formData.keys())) {
    if (!key.startsWith(ANSWER_FIELD_PREFIX)) continue;
    answers[key.slice(ANSWER_FIELD_PREFIX.length)] = formData.getAll(key).filter((value): value is string => typeof value === "string");
  }
  return answers;
}

function revalidateJobViews(jobId?: string) {
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/jobs/manage");
  revalidatePath("/dashboard");
  revalidatePath("/applications");
}

export async function createJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let jobId = "";
  const result = await runAction(async () => {
    const job = await createJobForEmployer(await getCurrentUser(), jobInput(formData));
    jobId = job.id;
    revalidateJobViews();
  });
  if (result?.error) return result;
  redirect(`/jobs/${jobId}?notice=published`);
}

export async function updateJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const jobId = text(formData, "jobId");
  const result = await runAction(async () => {
    await updateJobForEmployer(await getCurrentUser(), jobId, jobInput(formData));
    revalidateJobViews(jobId);
  });
  if (result?.error) return result;
  redirect(`/jobs/${jobId}?notice=updated`);
}

export async function closeJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const jobId = text(formData, "jobId");
    await closeJobForEmployer(await getCurrentUser(), jobId);
    revalidateJobViews(jobId);
    return "Job listing closed. It no longer accepts applications.";
  });
}

export async function applyToJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const application = await submitApplication(await getCurrentUser(), {
      jobId: text(formData, "jobId"),
      coverLetter: text(formData, "coverLetter"),
      includeCv: formData.get("includeCv") === "on",
      answers: answersInput(formData),
      documentIds: formData.getAll("documentIds").filter((value): value is string => typeof value === "string"),
    });
    revalidateJobViews(application.jobId);
    return "Application submitted. You can track its status from My applications.";
  });
}

export async function updateApplicationStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { jobId } = await updateApplicationStatusForEmployer(await getCurrentUser(), {
      applicationId: text(formData, "applicationId"),
      status: text(formData, "status"),
    });
    revalidateJobViews(jobId);
    return "Application status updated.";
  });
}

export async function withdrawMyApplication(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { jobId } = await withdrawApplication(await getCurrentUser(), { applicationId: text(formData, "applicationId") });
    revalidateJobViews(jobId);
    return "Application withdrawn.";
  });
}

export async function reconsiderApplication(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const { jobId } = await reconsiderApplicationForEmployer(await getCurrentUser(), {
      applicationId: text(formData, "applicationId"),
    });
    revalidateJobViews(jobId);
    return "Application moved back to under review.";
  });
}
