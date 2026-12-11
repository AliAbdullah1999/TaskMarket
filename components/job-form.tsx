import { ActionForm, SubmitButton } from "@/components/action-form";
import { QuestionEditor } from "@/components/question-editor";
import { QuestionSummary } from "@/components/screening";
import { Field, inputClass } from "@/components/ui";
import type { QuestionInput } from "@/lib/screening-rules";
import type { ActionState } from "@/lib/action-state";
import { CITIES, JOB_CATEGORIES } from "@/lib/constants";
import { employmentLabels, workplaceLabels } from "@/lib/format";

type JobDefaults = {
  id?: string;
  title?: string;
  description?: string;
  requirements?: string | null;
  category?: string;
  city?: string;
  employmentType?: string;
  workplaceType?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
};

/** What the screening section may offer: the saved questions, the plan limits, and whether they are frozen. */
export type ScreeningSetup = {
  questions: QuestionInput[];
  limit: number;
  allowAutoReject: boolean;
  /** The job has applications, so its questions are read-only. */
  frozen: boolean;
};

/** The job create/edit form. Validation is repeated on the server in lib/services/jobs.ts. */
export function JobForm({
  action,
  job = {},
  screening,
  submitLabel,
  pendingLabel,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  job?: JobDefaults;
  screening: ScreeningSetup;
  submitLabel: string;
  pendingLabel: string;
}) {
  return (
    <ActionForm action={action} className="space-y-6 rounded-xl border border-line bg-white shadow-card p-6 shadow-xs sm:p-8">
      {job.id ? <input type="hidden" name="jobId" value={job.id} /> : null}
      <Field label="Job title" hint="8–120 characters">
        <input name="title" required minLength={8} maxLength={120} defaultValue={job.title} placeholder="e.g. Senior Frontend Engineer" className={inputClass} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          <select name="category" required defaultValue={job.category ?? ""} className={inputClass}>
            <option value="" disabled>Select a category</option>
            {JOB_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
          </select>
        </Field>
        <Field label="City">
          <select name="city" required defaultValue={job.city ?? ""} className={inputClass}>
            <option value="" disabled>Select a location</option>
            {CITIES.map((city) => <option key={city}>{city}</option>)}
          </select>
        </Field>
        <Field label="Employment type">
          <select name="employmentType" required defaultValue={job.employmentType ?? "FULL_TIME"} className={inputClass}>
            {Object.entries(employmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Workplace type">
          <select name="workplaceType" required defaultValue={job.workplaceType ?? "ONSITE"} className={inputClass}>
            {Object.entries(workplaceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Minimum monthly salary (PKR)" hint="Optional">
          <input name="salaryMin" type="number" min="1" step="1" inputMode="numeric" defaultValue={job.salaryMin ?? ""} className={inputClass} />
        </Field>
        <Field label="Maximum monthly salary (PKR)" hint="Optional. Must not be lower than the minimum.">
          <input name="salaryMax" type="number" min="1" step="1" inputMode="numeric" defaultValue={job.salaryMax ?? ""} className={inputClass} />
        </Field>
      </div>
      <Field label="Role description" hint="At least 50 characters. Include responsibilities, schedule, and what success looks like.">
        <textarea name="description" required minLength={50} maxLength={10000} rows={8} defaultValue={job.description} className={inputClass} />
      </Field>
      <Field label="Requirements" hint="Optional. List the experience, qualifications, or skills candidates should have.">
        <textarea name="requirements" maxLength={5000} rows={5} defaultValue={job.requirements ?? ""} className={inputClass} />
      </Field>
      {screening.frozen ? (
        // No `questions` field is sent, so saving the rest of the form leaves them untouched.
        <section className="rounded-xl border border-line p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Screening questions</h2>
          <p className="mb-3 mt-1 text-xs leading-5 text-slate-500">
            {screening.questions.length
              ? "This job has received applications, so its questions can no longer be changed. Every applicant answers the same set."
              : "This job has received applications, so screening questions can no longer be added."}
          </p>
          {screening.questions.length ? <QuestionSummary questions={screening.questions} /> : null}
        </section>
      ) : (
        <QuestionEditor initial={screening.questions} limit={Math.max(screening.limit, screening.questions.length)} allowAutoReject={screening.allowAutoReject} />
      )}
      <div className="flex justify-end">
        <SubmitButton pendingLabel={pendingLabel}>{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}
