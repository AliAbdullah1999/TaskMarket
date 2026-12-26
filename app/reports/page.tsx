import type { Metadata } from "next";
import Link from "next/link";
import { fileReport } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, EmptyState, Field, Icon, Notice, PageHeader, Panel, inputClass, workspaceMain } from "@/components/ui";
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
    <main className={`${workspaceMain} max-w-6xl`}>
      <PageHeader
        eyebrow="Report a problem"
        title={worker ? "Tell us about an employer" : "Tell us about a worker profile"}
        description="Every report is read by a person on our team. The other account is not told who reported it, and nothing happens to an account automatically."
      />
      {!user.emailVerifiedAt ? <Notice tone="warning" className="mb-6">Confirm your email address before sending a report.</Notice> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel icon="flag" title="Send a report" description={worker ? "About an employer who received your contact details." : "About a worker profile you have seen."}>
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
            ) : <p className="text-sm leading-6 text-slate-700">No employer has received your contact details yet, so there is nobody to report. If someone contacts you claiming to be from an employer on this site, write to our support team from the <Link href="/contact" className="font-semibold text-brand hover:underline">Contact page</Link>.</p>
          ) : subject ? (
            <ActionForm action={fileReport} resetOnSuccess className="space-y-5">
              <input type="hidden" name="profileId" value={subject.id} />
              <p className="flex items-center gap-2.5 rounded-lg border border-brand-soft-strong bg-brand-soft px-4 py-3 text-sm text-slate-800"><Icon name="user" className="text-brand" /><span>Reporting <strong>Worker {workerRef(subject.id)}</strong>{subject.headline ? ` · ${redactContact(subject.headline)}` : ""}</span></p>
              <ReportFields categories={categories} />
            </ActionForm>
          ) : (
            <p className="text-sm leading-6 text-slate-700">To report a worker, open their profile from <Link href="/candidates" className="font-semibold text-brand hover:underline">Find workers</Link> or <Link href="/contacts" className="font-semibold text-brand hover:underline">Unlocked contacts</Link> and choose “Report it to our team”.</p>
          )}
        </Panel>
        <Panel icon="shield" title="What happens to a report" flush>
          <ul className="divide-y divide-line text-[13px] leading-5 text-slate-700">
            <li className="flex gap-2.5 px-5 py-3.5"><Icon name="eye" className="mt-0.5 text-brand" />A person on our team reads it. Reports are not decided by a computer.</li>
            <li className="flex gap-2.5 px-5 py-3.5"><Icon name="lock" className="mt-0.5 text-brand" />The other account is not told who sent it.</li>
            <li className="flex gap-2.5 px-5 py-3.5"><Icon name="clock" className="mt-0.5 text-brand" />Nothing happens to an account automatically. You can follow the status of your report on this page.</li>
          </ul>
        </Panel>
      </div>
      <section className="mt-10">
        <h2 className="text-lg font-semibold text-slate-950">Your reports <span className="font-normal text-slate-500 tabular-nums">({mine.length})</span></h2>
        {mine.length ? (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {mine.map((report) => (
              <li key={report.id} className="p-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{reportCategoryLabels[report.category]} · {worker ? report.subjectLabel : `Worker${report.subjectProfileId ? ` ${workerRef(report.subjectProfileId)}` : ""}`}</p>
                  <Badge tone={reportStatusMeta[report.status].tone}>{reportStatusMeta[report.status].label}</Badge>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{report.details}</p>
                <p className="mt-2 text-[13px] text-slate-500">Sent {formatDate(report.createdAt, true)}{report.resolvedAt ? ` · reviewed ${formatDate(report.resolvedAt)}` : ""}</p>
              </li>
            ))}
          </ul>
        ) : <div className="mt-4"><EmptyState title="You have not sent any reports" description="Reports you send appear here with their status." /></div>}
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
