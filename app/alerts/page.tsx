import type { Metadata } from "next";
import Link from "next/link";
import { createAlert, deleteAlert } from "@/app/actions/alerts";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field, Notice, PageHeader, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES, JOB_CATEGORIES } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { MAX_JOB_ALERTS, describeJobAlert, jobAlertSearchPath, listJobAlerts } from "@/lib/services/alerts";

export const metadata: Metadata = { title: "Job alerts" };

export default async function JobAlertsPage() {
  const user = await requireUser(["CANDIDATE"]);
  const alerts = await listJobAlerts(user.id);
  const full = alerts.length >= MAX_JOB_ALERTS;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Candidate workspace"
        title="Job alerts"
        description="Save a search and we will email you when new matching jobs are posted. One email a day at most, and only when there is something new."
      />
      {!user.emailVerifiedAt ? (
        <Notice tone="warning" className="mb-6">Confirm your email address first. Alerts are sent to {user.email}.</Notice>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <h2 className="text-lg font-bold text-slate-950">Your alerts ({alerts.length} of {MAX_JOB_ALERTS})</h2>
          {alerts.length === 0 ? (
            <p className="mt-3 text-sm leading-6 text-slate-600">No alerts yet. Create one here, or search for jobs and choose “Email me new jobs like these”.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {alerts.map((alert) => (
                <li key={alert.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-alert-id={alert.id}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{describeJobAlert(alert)}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Created {formatDate(alert.createdAt)} · <Link href={jobAlertSearchPath(alert)} className="font-semibold text-emerald-800 hover:underline">See matching jobs</Link>
                    </p>
                  </div>
                  <ActionForm action={deleteAlert} className="[&>p]:mt-0">
                    <input type="hidden" name="alertId" value={alert.id} />
                    <SubmitButton variant="danger" className="px-4 py-2" pendingLabel="Removing…">Remove</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-slate-950">New alert</h2>
          {full ? (
            <p className="mt-3 text-sm leading-6 text-slate-600">You have the maximum of {MAX_JOB_ALERTS} alerts. Remove one to add another.</p>
          ) : (
            <ActionForm action={createAlert} className="mt-4 space-y-4" resetOnSuccess>
              <Field label="Keyword" hint="Optional. A job title, skill or company name.">
                <input name="keyword" maxLength={100} placeholder="e.g. Accountant" className={inputClass} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <select name="category" defaultValue="" className={inputClass}>
                    <option value="">All categories</option>
                    {JOB_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </Field>
                <Field label="Location">
                  <select name="city" defaultValue="" className={inputClass}>
                    <option value="">All locations</option>
                    {CITIES.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </Field>
              </div>
              <p className="text-xs leading-5 text-slate-500">Leave everything empty to hear about every new job. Each alert email has a link that stops all alert emails.</p>
              <SubmitButton pendingLabel="Saving…">Create alert</SubmitButton>
            </ActionForm>
          )}
        </Card>
      </div>
    </main>
  );
}
