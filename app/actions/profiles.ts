"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { type ActionState, fail, int, runAction, text } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { saveCandidateProfile, saveEmployerProfile } from "@/lib/services/profiles";
import { notifyImmediateSearchesForUser } from "@/lib/services/saved-searches";

export async function updateCandidateProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    await saveCandidateProfile(user, {
      headline: text(formData, "headline"),
      summary: text(formData, "summary"),
      skills: text(formData, "skills"),
      experienceYears: int(formData, "experienceYears"),
      isPublic: formData.get("isPublic") === "on",
      workType: text(formData, "workType"),
      // The profile form posts the preference fields with a marker; a form without it leaves them untouched.
      details: formData.get("hasDetails") === "1"
        ? {
            preferredHours: text(formData, "preferredHours"),
            preferredShifts: formData.getAll("preferredShifts").map(String),
            preferredCities: formData.getAll("preferredCities").map(String),
            maxTravelKm: int(formData, "maxTravelKm"),
            willingToRelocate: formData.get("willingToRelocate") === "on",
            expectedDailyWage: int(formData, "expectedDailyWage"),
            expectedHourlyRate: int(formData, "expectedHourlyRate"),
            minimumTaskCharge: int(formData, "minimumTaskCharge"),
            expectedMonthlySalary: int(formData, "expectedMonthlySalary"),
            employmentStatus: text(formData, "employmentStatus"),
            noticePeriodDays: int(formData, "noticePeriodDays"),
            preferredEmploymentType: text(formData, "preferredEmploymentType"),
            education: text(formData, "education"),
            languages: formData.getAll("languages").map(String),
            certifications: text(formData, "certifications"),
          }
        : undefined,
    });
    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/candidates");
    // Employers waiting for a worker like this one are told after the response is sent.
    if (user) after(() => notifyImmediateSearchesForUser(user.id));
    return "Profile saved.";
  });
}

export async function updateEmployerProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(async () => {
    await saveEmployerProfile(await getCurrentUser(), {
      companyName: text(formData, "companyName"),
      industry: text(formData, "industry"),
      website: text(formData, "website"),
      description: text(formData, "description"),
      employerKind: text(formData, "employerKind") || undefined,
    });
    revalidatePath("/profile");
    revalidatePath("/dashboard");
    return "Company profile saved.";
  });
}

export async function transitionLegacyAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const user = await getCurrentUser();
    if (!user || !["CUSTOMER", "BUSINESS", "TASKER"].includes(user.userType)) {
      fail("This account has already been updated.");
    }

    const role = text(formData, "role");
    if (role !== "CANDIDATE" && role !== "EMPLOYER") fail("Choose a candidate or employer account.");

    await prisma.$transaction(async (tx) => {
      if (role === "CANDIDATE") {
        await tx.candidateProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id, skills: [], isPublic: true },
          update: {},
        });
      } else {
        const companyName = user.businessName?.trim() || user.fullName;
        await tx.employerProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id, companyName },
          update: {},
        });
        if (!user.businessName) {
          await tx.user.update({ where: { id: user.id }, data: { businessName: companyName } });
        }
      }

      await tx.user.update({ where: { id: user.id }, data: { userType: role } });
    });

    revalidatePath("/dashboard");
    revalidatePath("/profile");
  });
  if (result?.error) return result;
  redirect("/dashboard");
}
