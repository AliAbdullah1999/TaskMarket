import type { CandidateProfile } from "@prisma/client";
import { confirmMyProfile, updateAvailability } from "@/app/actions/worker";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Field, FormSection, Icon, Panel, inputClass, labelClass } from "@/components/ui";
import { availabilityText } from "@/components/worker-facts";
import {
  AVAILABILITY_DEFAULT_DAYS, AVAILABILITY_MAX_DAYS, AVAILABILITY_OPTIONS, CITIES, EDUCATION_LEVELS, EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, LANGUAGES, SHIFTS,
  availabilityLabels, educationLabels, employmentStatusLabels, reconfirmDays, shiftLabels,
} from "@/lib/constants";
import { employmentLabels, formatDate } from "@/lib/format";
import { toPktDateInput } from "@/lib/services/availability";
import { freshnessMeta, freshnessOf } from "@/lib/services/freshness";

const chip = "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-surface px-3 text-sm text-slate-700 hover:border-brand has-checked:border-brand has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand-deep";
const subheading = "text-sm font-semibold text-slate-900";

/**
 * The preference fields inside the worker's profile form. Pay fields for both kinds of
 * work are on the page; the server keeps only those of the kind the worker chose.
 */
export function WorkerPreferenceFields({ profile }: { profile: CandidateProfile | null }) {
  return (
    <>
      <input type="hidden" name="hasDetails" value="1" />
      <FormSection step={2} id="pay" title="What you expect to be paid" description="Optional. Fill in the part for the kind of work you chose above; the other part is ignored. Amounts are whole rupees.">
        <div className="rounded-lg border border-line p-4">
        <p className={subheading}>Daily-wage or task work</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field label="Daily wage (PKR)"><input name="expectedDailyWage" inputMode="numeric" defaultValue={profile?.expectedDailyWage ?? ""} placeholder="e.g. 2000" className={inputClass} /></Field>
          <Field label="Hourly rate (PKR)"><input name="expectedHourlyRate" inputMode="numeric" defaultValue={profile?.expectedHourlyRate ?? ""} placeholder="e.g. 300" className={inputClass} /></Field>
          <Field label="Smallest job you take (PKR)"><input name="minimumTaskCharge" inputMode="numeric" defaultValue={profile?.minimumTaskCharge ?? ""} placeholder="e.g. 500" className={inputClass} /></Field>
        </div>
        </div>
        <div className="rounded-lg border border-line p-4">
        <p className={subheading}>Salaried job</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label="Monthly salary (PKR)"><input name="expectedMonthlySalary" inputMode="numeric" defaultValue={profile?.expectedMonthlySalary ?? ""} placeholder="e.g. 45000" className={inputClass} /></Field>
          <Field label="Your situation now">
            <select name="employmentStatus" defaultValue={profile?.employmentStatus ?? ""} className={inputClass}>
              <option value="">Prefer not to say</option>
              {EMPLOYMENT_STATUSES.map((item) => <option key={item} value={item}>{employmentStatusLabels[item]}</option>)}
            </select>
          </Field>
          <Field label="Notice period (days)" hint="0 if you can start at once"><input name="noticePeriodDays" inputMode="numeric" defaultValue={profile?.noticePeriodDays ?? ""} className={inputClass} /></Field>
          <Field label="Kind of job you want">
            <select name="preferredEmploymentType" defaultValue={profile?.preferredEmploymentType ?? ""} className={inputClass}>
              <option value="">Any</option>
              {EMPLOYMENT_TYPES.map((item) => <option key={item} value={item}>{employmentLabels[item] ?? item}</option>)}
            </select>
          </Field>
        </div>
        </div>
      </FormSection>

      <FormSection step={3} id="place" title="Where and when you can work" description="Optional. Helps employers who filter by city, distance or shift.">
        <div>
        <p className={labelClass}>Other cities you can work in (up to 5)</p>
        <div className="flex flex-wrap gap-2">
          {CITIES.map((city) => <label key={city} className={chip}><input type="checkbox" name="preferredCities" value={city} defaultChecked={profile?.preferredCities.includes(city)} className="h-4 w-4 accent-brand" />{city}</label>)}
        </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How far you will travel (km)" hint="Leave empty if it does not matter"><input name="maxTravelKm" inputMode="numeric" defaultValue={profile?.maxTravelKm ?? ""} className={inputClass} /></Field>
          <Field label="Working hours you prefer" hint="For example: 9am to 6pm, not Sundays"><input name="preferredHours" maxLength={80} defaultValue={profile?.preferredHours ?? ""} className={inputClass} /></Field>
        </div>
        <div>
        <p className={labelClass}>Shifts</p>
        <div className="flex flex-wrap gap-2">
          {SHIFTS.map((shift) => <label key={shift} className={chip}><input type="checkbox" name="preferredShifts" value={shift} defaultChecked={profile?.preferredShifts.includes(shift)} className="h-4 w-4 accent-brand" />{shiftLabels[shift]}</label>)}
        </div>
        </div>
        <label className="flex min-h-11 items-center gap-2.5 text-sm text-slate-800"><input type="checkbox" name="willingToRelocate" defaultChecked={profile?.willingToRelocate ?? false} className="h-4 w-4 accent-brand" />I am willing to move to another city for work</label>
      </FormSection>

      <FormSection step={4} id="education" title="Education, languages and certificates" description="Optional.">
        <Field label="Highest education" className="max-w-sm">
          <select name="education" defaultValue={profile?.education ?? ""} className={inputClass}>
            <option value="">Prefer not to say</option>
            {EDUCATION_LEVELS.map((item) => <option key={item} value={item}>{educationLabels[item]}</option>)}
          </select>
        </Field>
        <div>
        <p className={labelClass}>Languages you speak</p>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((language) => <label key={language} className={chip}><input type="checkbox" name="languages" value={language} defaultChecked={profile?.languages.includes(language)} className="h-4 w-4 accent-brand" />{language}</label>)}
        </div>
        </div>
        <Field label="Certificates and licences" hint="Names only, separated by commas. For example: DAE Electrical, LTV driving licence. Upload the documents in your portfolio; our team can check them on the Verification page.">
          <input name="certifications" maxLength={800} defaultValue={profile?.certifications.join(", ") ?? ""} className={inputClass} />
        </Field>
      </FormSection>
    </>
  );
}

/** The worker's own statement of when they can work. Saved on its own, so it takes one tap to keep current. */
export function AvailabilityCard({ profile }: { profile: CandidateProfile | null }) {
  const now = new Date();
  const current = profile ? availabilityText(profile, now) : null;
  const lapsed = Boolean(profile?.availability && !current);
  return (
    <Panel id="availability" icon="calendar" title="When you can work" description="Saved on its own, so it takes one tap to keep current." action={current ? <Badge tone={current.tone}>{current.label}</Badge> : <Badge tone={lapsed ? "amber" : "slate"}>{lapsed ? "Expired: please set it again" : "Not set"}</Badge>}>
      <p className="mb-5 text-sm leading-6 text-slate-600">
        Employers can search for workers who are free now. Your answer stays on your profile for the number of days you choose, then it is removed so that employers never see old information.
        {current && profile?.availabilityExpiresAt ? ` Yours is shown until ${formatDate(profile.availabilityExpiresAt)}.` : ""}
      </p>
      {!profile ? <p className="rounded-lg border border-line bg-surface-muted p-3 text-sm text-slate-700">Save your profile first, then set your availability.</p> : (
        <ActionForm action={updateAvailability}>
          <fieldset>
            <legend className="sr-only">Availability</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {AVAILABILITY_OPTIONS.map((item) => (
                <label key={item} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:border-brand has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-deep has-checked:ring-1 has-checked:ring-brand">
                  <input type="radio" name="availability" value={item} required defaultChecked={(current ? profile.availability : null) === item} className="h-4 w-4 accent-brand" />{availabilityLabels[item]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Available from" hint="Only for “Available from a date”">
              <input type="date" name="availableFrom" defaultValue={profile.availableFrom && profile.availability === "AVAILABLE_FROM_DATE" ? toPktDateInput(profile.availableFrom) : ""} className={inputClass} />
            </Field>
            <Field label="Keep this on my profile for" hint={`Up to ${AVAILABILITY_MAX_DAYS} days`}>
              <select name="validDays" defaultValue={String(AVAILABILITY_DEFAULT_DAYS)} className={inputClass}>
                {[3, 7, 14, 30, 60].filter((days) => days <= AVAILABILITY_MAX_DAYS).map((days) => <option key={days} value={days}>{days} days</option>)}
              </select>
            </Field>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm leading-6 text-slate-700"><input type="checkbox" name="urgentAvailable" defaultChecked={profile.urgentAvailable} className="mt-1 h-4 w-4 accent-brand" /><span>I can take urgent work at short notice</span></label>
          <div className="mt-5 flex justify-end border-t border-line pt-4"><SubmitButton pendingLabel="Saving…">Save availability</SubmitButton></div>
        </ActionForm>
      )}
    </Panel>
  );
}

/** Completeness and freshness of the worker's profile, with the one-click confirmation. */
export function FreshnessCard({ profile, steps, score }: { profile: CandidateProfile | null; steps: { key: string; label: string; done: boolean }[]; score: number }) {
  if (!profile) return null;
  const status = freshnessOf(profile.lastConfirmedAt);
  const stale = status === "NEEDS_CONFIRMATION" || status === "INACTIVE";
  const missing = steps.filter((step) => !step.done);
  return (
    <Panel title="Profile health" action={<Badge tone={freshnessMeta[status].tone}>{freshnessMeta[status].label}</Badge>} flush>
      <div className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[28px] font-semibold leading-none tabular-nums text-slate-950">{score}%</p>
        <p className="text-[13px] text-slate-500">complete</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-soft-strong" role="img" aria-label={`Profile ${score}% complete`}><div className="h-full rounded-full bg-brand" style={{ width: `${score}%` }} /></div>
      {missing.length ? (
        <>
          <p className="mt-4 text-[13px] font-semibold text-slate-900">Still to add</p>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-5 text-slate-600">{missing.slice(0, 5).map((step) => <li key={step.key} className="flex items-start gap-2"><span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{step.label}</li>)}</ul>
        </>
      ) : <p className="mt-4 flex items-center gap-2 text-[13px] leading-5 text-slate-700"><Icon name="check" className="text-emerald-700" />Your profile is complete.</p>}
      </div>
      <div className="border-t border-line bg-brand-subtle p-5">
        <p className="text-[13px] leading-5 text-slate-600">
          Last confirmed {formatDate(profile.lastConfirmedAt)}. {stale ? "Employers now see your profile after the ones confirmed recently. One tap puts it back." : `We ask you to confirm it every ${reconfirmDays()} days so employers know it is current.`}
        </p>
        <ActionForm action={confirmMyProfile} className="mt-3">
          <SubmitButton variant={stale ? "primary" : "secondary"} className="min-h-10 w-full px-4">Yes, my profile is still correct</SubmitButton>
        </ActionForm>
      </div>
    </Panel>
  );
}
