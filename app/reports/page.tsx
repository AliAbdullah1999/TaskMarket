import type { Metadata } from "next";
import Link from "next/link";
import { fileReport } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Card, EmptyState, Field, Notice, PageHeader, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { workerRef } from "@/lib/services/candidates";
import {
  EMPLOYER_REPORT_CATEGORIES, REPORT_DETAILS_MAX, REPORT_DETAILS_MIN, WORKER_REPORT_CATEGORIES,
  listMyAbuseReports, listReportableEmployers, reportCategoryLabels, reportStatusMeta,
} from "@/lib/services/moderation";

export const metadata: Metadata = { title: "Report a problem" };

export default async function ReportsPage(props: PageProps<"/reports">) {
  const user = await requireUser(["CANDIDATE", "EMPLOYER"]);
  const worker = user.userType === "CANDIDATE";
  const raw = (await props.searchParams).worker;
  const profileId = !worker && typeof raw === "string" ? raw : "";
  const [mine, employers, subject] = await Promise.all([
    listMyAbuseReports(user),
    listReportableEmployers(user),
    // Only the headline is read here; whether this employer may report the worker is decided when the report is sent.
    profileId ? prisma.candidateProfile.findUnique({ where: { id: profileId }, select: { id: true, headline: true } }) : null,
  ]);
  const categories = worker ? WORKER_REPORT_CATEGORIES : EMPLOYER_REPORT_CATEGORIES;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader
        eyebrow="Report a problem"
        title={worker ? "Tell us about an employer" : "Tell us about a worker profile"}
        description="Every report is read by a person on our team. The other account is not told who reported it, and nothing happens to an account automatically."
      />
      {!user.emailVerifiedAt ? <Notice tone="warning" className="mb-6">Confirm your email address before sending a report.</Notice> : null}
      <Card className="sm:p-8">
        {worker ? (
          employers.length ? (
            <ActionForm action={fileReport} resetOnSuccess className="space-y-5">
              <Field label="Which employer?" hint="These are the employers who received your contact details.">
                <select name="unlockId" required defaultValue="" className={inputClass}>
                  <option value="" disabled>Choose an employer</option>
                  {employers.map((employer) => <option key={employer.unlockId} value={employer.unlockId}>{employer.name}{employer.city ? `, ${employer.city}` : ""} · unlocked {formatDate(employer.unlockedAt)}</option>)}
                </select>
              </Field>
              <ReportFields categories={categories} />
            </ActionForm>
          ) : <p className="text-sm leading-6 text-slate-700">No employer has received your contact details yet, so there is nobody to report. If someone contacts you claiming to be from an employer on this site, write to our support team from the Contact page.</p>
        ) : subject ? (
          <ActionForm action={fileReport} resetOnSuccess className="space-y-5">
            <input type="hidden" name="profileId" value={subject.id} />
            <p className="rounded-lg border border-line bg-surface-muted p-3 text-sm text-slate-800">Reporting <strong>Worker {workerRef(subject.id)}</strong>{subject.headline ? ` · ${redactContact(subject.headline)}` : ""}</p>
            <ReportFields categories={categories} />
          </ActionForm>
        ) : (
          <p className="text-sm leading-6 text-slate-700">To report a worker, open their profile from <Link href="/candidates" className="font-semibold text-brand hover:underline">Find workers</Link> or <Link href="/contacts" className="font-semibold text-brand hover:underline">Unlocked contacts</Link> and choose “Report it to our team”.</p>
        )}
      </Card>
      <section className="mt-10">
        <h2 className="text-lg font-semibold text-slate-950">Your reports</h2>
        {mine.length ? (
          <ul className="mt-3 space-y-3">
            {mine.map((report) => (
              <li key={report.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{reportCategoryLabels[report.category]} · {worker ? report.subjectLabel : `Worker${report.subjectProfileId ? ` ${workerRef(report.subjectProfileId)}` : ""}`}</p>
                  <Badge tone={reportStatusMeta[report.status].tone}>{reportStatusMeta[report.status].label}</Badge>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{report.details}</p>
                <p className="mt-2 text-xs text-slate-500">Sent {formatDate(report.createdAt, true)}{report.resolvedAt ? ` · reviewed ${formatDate(report.resolvedAt)}` : ""}</p>
              </li>
            ))}
          </ul>
        ) : <div className="mt-3"><EmptyState title="You have not sent any reports" description="Reports you send appear here with their status." /></div>}
      </section>
    </main>
  );
}

function ReportFields({ categories }: { categories: readonly (keyof typeof reportCategoryLabels)[] }) {
  return (
    <>
      <Field label="What is the problem?">
        <select name="category" required defaultValue="" className={inputClass}>
          <option value="" disabled>Choose one</option>
          {categories.map((category) => <option key={category} value={category}>{reportCategoryLabels[category]}</option>)}
        </select>
      </Field>
      <Field label="What happened?" hint={`${REPORT_DETAILS_MIN}–${REPORT_DETAILS_MAX} characters. Say what happened and when. Only our team reads this.`}>
        <textarea name="details" required minLength={REPORT_DETAILS_MIN} maxLength={REPORT_DETAILS_MAX} rows={5} className={inputClass} />
      </Field>
      <div className="flex justify-end"><SubmitButton pendingLabel="Sending…">Send report</SubmitButton></div>
    </>
  );
}
