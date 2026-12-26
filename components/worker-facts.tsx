import type { VerificationKind } from "@prisma/client";
import { Badge } from "@/components/ui";
import { availabilityLabels, educationLabels, employmentStatusLabels, shiftLabels } from "@/lib/constants";
import { employmentLabels, formatDate, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { effectiveAvailability } from "@/lib/services/availability";
import { type ActivityBucket, type PublicCandidate, activityLabels } from "@/lib/services/candidates";
import { freshnessMeta, freshnessOf } from "@/lib/services/freshness";
import { verificationKindLabels } from "@/lib/services/verification";

export type WorkerSignals = { verified: VerificationKind[]; activity: ActivityBucket } | undefined;

const availabilityTone = { AVAILABLE_NOW: "green", AVAILABLE_TOMORROW: "green", AVAILABLE_THIS_WEEK: "green", AVAILABLE_FROM_DATE: "blue", CURRENTLY_WORKING: "amber", NOT_AVAILABLE: "slate" } as const;

/** What a worker says about when they can start, as employers read it. Null once the statement has lapsed. */
export function availabilityText(candidate: Pick<PublicCandidate, "availability" | "availableFrom" | "availabilityExpiresAt">, now = new Date()) {
  const state = effectiveAvailability(candidate, now);
  if (!state) return null;
  const label = state === "AVAILABLE_FROM_DATE" && candidate.availableFrom ? `Available from ${formatDate(candidate.availableFrom)}` : availabilityLabels[state];
  return { state, label, tone: availabilityTone[state] };
}

/**
 * The trust and freshness badges of one worker. A badge appears only for a check an
 * administrator approved; an uploaded document alone never produces one.
 */
export function WorkerBadges({ candidate, signals, now = new Date(), compact = false }: { candidate: PublicCandidate; signals: WorkerSignals; now?: Date; compact?: boolean }) {
  const availability = availabilityText(candidate, now);
  const freshness = freshnessOf(candidate.lastConfirmedAt, now);
  const showFreshness = !compact || freshness === "RECENT" || freshness === "NEEDS_CONFIRMATION" || freshness === "INACTIVE";
  const items = [
    ...(signals?.verified ?? []).filter((kind) => kind !== "EMPLOYER").map((kind) => <Badge key={kind} tone="green">{verificationKindLabels[kind].badge}</Badge>),
    availability ? <Badge key="availability" tone={availability.tone}>{availability.label}</Badge> : null,
    candidate.urgentAvailable && availability && availability.tone === "green" ? <Badge key="urgent" tone="amber">Takes urgent work</Badge> : null,
    signals?.activity && signals.activity !== "OLDER" ? <Badge key="activity" tone="blue">{activityLabels[signals.activity]}</Badge> : null,
    showFreshness ? <Badge key="freshness" tone={freshnessMeta[freshness].tone}>{freshness === "NEEDS_CONFIRMATION" ? "Not confirmed recently" : freshnessMeta[freshness].label}</Badge> : null,
  ].filter(Boolean);
  if (!items.length) return null;
  return <div className="flex flex-wrap gap-1.5">{items}</div>;
}

/** What the worker expects to be paid, in the terms of their own category only. */
export function payText(candidate: PublicCandidate) {
  if (candidate.workType === "SALARIED") return candidate.expectedMonthlySalary ? `${formatPKR(candidate.expectedMonthlySalary)} a month` : null;
  const parts = [
    candidate.expectedDailyWage ? `${formatPKR(candidate.expectedDailyWage)} a day` : null,
    candidate.expectedHourlyRate ? `${formatPKR(candidate.expectedHourlyRate)} an hour` : null,
    candidate.minimumTaskCharge ? `tasks from ${formatPKR(candidate.minimumTaskCharge)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Every public fact about a worker as label and value, for the profile page and the comparison. Free text is redacted. */
export function workerFacts(candidate: PublicCandidate, signals: WorkerSignals, now = new Date()) {
  const availability = availabilityText(candidate, now);
  const locations = [candidate.user.city, ...candidate.preferredCities.filter((city) => city !== candidate.user.city)].filter(Boolean).join(", ");
  return {
    trade: redactContact(candidate.headline) ?? "Not stated",
    experience: candidate.experienceYears === null ? "Not stated" : `${candidate.experienceYears} ${candidate.experienceYears === 1 ? "year" : "years"}`,
    verification: (signals?.verified ?? []).filter((kind) => kind !== "EMPLOYER").map((kind) => verificationKindLabels[kind].badge).join(", ") || "No checks yet",
    availability: availability ? `${availability.label}${candidate.urgentAvailable && availability.tone === "green" ? " · takes urgent work" : ""}` : "Not stated",
    pay: payText(candidate) ?? "Not stated",
    employment: candidate.workType === "SALARIED"
      ? [candidate.employmentStatus ? employmentStatusLabels[candidate.employmentStatus] : null, candidate.preferredEmploymentType ? `wants ${employmentLabels[candidate.preferredEmploymentType]?.toLowerCase() ?? "work"}` : null, candidate.noticePeriodDays !== null ? (candidate.noticePeriodDays === 0 ? "can start at once" : `${candidate.noticePeriodDays} days' notice`) : null].filter(Boolean).join(" · ") || "Not stated"
      : null,
    locations: locations || "Not stated",
    travel: [candidate.maxTravelKm ? `Travels up to ${candidate.maxTravelKm} km` : null, candidate.willingToRelocate ? "willing to relocate" : null].filter(Boolean).join(" · ") || "Not stated",
    hours: [candidate.preferredShifts.map((shift) => shiftLabels[shift as keyof typeof shiftLabels] ?? shift).join(", "), redactContact(candidate.preferredHours)].filter(Boolean).join(" · ") || "Not stated",
    education: candidate.education ? educationLabels[candidate.education] : "Not stated",
    languages: candidate.languages.join(", ") || "Not stated",
    certifications: candidate.certifications.map((item) => redactContact(item)).join(", ") || "None listed",
    skills: candidate.skills.map((skill) => redactContact(skill)).join(", ") || "None listed",
    activity: signals?.activity ? activityLabels[signals.activity] : "Not known",
    freshness: `${freshnessMeta[freshnessOf(candidate.lastConfirmedAt, now)].label} · confirmed ${formatDate(candidate.lastConfirmedAt)}`,
    completeness: `${candidate.completeness}%`,
  };
}
