import type { Metadata } from "next";
import { closeReport, noteOnReport, takeReport } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Pagination, pageParam } from "@/components/pagination";
import { Badge, Card, EmptyState, Field, PageHeader, buttonClass, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { EMPLOYER_REPORT_CATEGORIES, WORKER_REPORT_CATEGORIES, listAbuseReports, reportCategoryLabels, reportStatusMeta } from "@/lib/services/moderation";

export const metadata: Metadata = { title: "Reports" };

type Person = { fullName: string; email: string; phone: string | null; userType: string; status: string; city: string | null; businessName: string | null; createdAt: Date };

function PersonBlock({ title, person, signals }: { title: string; person: Person; signals: string[] }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
      <p className="mt-1.5 text-sm font-semibold text-slate-900">{person.businessName ?? person.fullName} <span className="font-normal text-slate-500">· {person.userType === "EMPLOYER" ? "Employer" : "Worker"}</span></p>
      <p className="mt-0.5 break-words text-xs leading-5 text-slate-600">{person.email}{person.phone ? ` · ${person.phone}` : ""}{person.city ? ` · ${person.city}` : ""} · joined {formatDate(person.createdAt)}</p>
      {person.status !== "ACTIVE" ? <p className="mt-1.5"><Badge tone="red">{person.status === "SUSPENDED" ? "Suspended" : person.status}</Badge></p> : null}
      {signals.length ? <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-900">{signals.map((signal) => <li key={signal} className="rounded bg-amber-50 px-2 py-1">{signal}</li>)}</ul> : null}
    </div>
  );
}

export default async function AdminReportsPage(props: PageProps<"/admin/account-reports">) {
  const user = await requireUser(["ADMIN"]);
  const params = await props.searchParams;
  const status = typeof params.status === "string" ? params.status : "";
  const category = typeof params.category === "string" ? params.category : "";
  const result = await listAbuseReports(user, { status, category, page: pageParam(params.page) });

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Administration" title="Reports about accounts" description="A report is a request to look, not proof. Nothing is suspended automatically: suspending an account is your decision, and it is recorded in the audit log with your reason." />
      <form className="mb-6 grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block">
          <span className={labelClass}>Status</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">Waiting or being reviewed</option>
            {(["OPEN", "IN_REVIEW", "ACTIONED", "DISMISSED"] as const).map((item) => <option key={item} value={item}>{reportStatusMeta[item].label}</option>)}
            <option value="all">All reports</option>
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Category</span>
          <select name="category" defaultValue={category} className={inputClass}>
            <option value="">All categories</option>
            {[...WORKER_REPORT_CATEGORIES, ...EMPLOYER_REPORT_CATEGORIES].map((item) => <option key={item} value={item}>{reportCategoryLabels[item]}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClass.secondary}>Filter</button>
      </form>
      {result.items.length ? (
        <ul className="space-y-6">
          {result.items.map((report) => {
            const open = report.status === "OPEN" || report.status === "IN_REVIEW";
            return (
              <li key={report.id}>
                <Card className="sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-950">{reportCategoryLabels[report.category]}</h2>
                    <Badge tone={reportStatusMeta[report.status].tone}>{reportStatusMeta[report.status].label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Sent {formatDate(report.createdAt, true)}{report.assignedTo ? ` · assigned to ${report.assignedTo.fullName}` : ""}{report.resolvedAt ? ` · closed ${formatDate(report.resolvedAt, true)}${report.resolvedBy ? ` by ${report.resolvedBy.fullName}` : ""}` : ""}</p>
                  <p className="mt-3 whitespace-pre-line rounded-lg bg-surface-muted p-3 text-sm leading-6 text-slate-800">{report.details}</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <PersonBlock title="Reported account" person={report.subject} signals={report.subjectSignals} />
                    <PersonBlock title="Reported by" person={report.reporter} signals={report.reporterSignals} />
                  </div>
                  {report.resolutionNote ? <p className="mt-4 text-sm text-slate-700"><strong>Decision note:</strong> {report.resolutionNote}</p> : null}
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Internal notes</p>
                    {report.notes.length ? (
                      <ul className="mt-2 space-y-2">{report.notes.map((note) => <li key={note.id} className="text-sm leading-6 text-slate-800"><span className="text-xs text-slate-500">{note.author.fullName} · {formatDate(note.createdAt, true)}</span><br /><span className="whitespace-pre-line">{note.body}</span></li>)}</ul>
                    ) : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
                    <ActionForm action={noteOnReport} resetOnSuccess className="mt-3 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="reportId" value={report.id} />
                      <label className="block min-w-0 flex-1"><span className="sr-only">Internal note</span><input name="body" required minLength={2} maxLength={1000} placeholder="Add an internal note (never shown to members)" className={inputClass} /></label>
                      <SubmitButton variant="secondary" className="min-h-11 px-4">Add note</SubmitButton>
                    </ActionForm>
                  </div>
                  {open ? (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      {report.status === "OPEN" || report.assignedTo?.id !== user.id ? (
                        <ActionForm action={takeReport} className="mb-4">
                          <input type="hidden" name="reportId" value={report.id} />
                          <SubmitButton variant="secondary" className="min-h-10 px-4">Assign to me and start review</SubmitButton>
                        </ActionForm>
                      ) : null}
                      <ActionForm action={closeReport} className="space-y-3">
                        <input type="hidden" name="reportId" value={report.id} />
                        <Field label="Reason for the decision" hint="Kept in the audit log. Not shown to either account."><textarea name="note" required minLength={5} maxLength={500} rows={2} className={inputClass} /></Field>
                        {report.subject.status === "ACTIVE" ? <label className="flex items-start gap-2 text-sm leading-6 text-slate-800"><input type="checkbox" name="suspend" className="mt-1 h-4 w-4 accent-brand" /><span>Also suspend the reported account (only with “Uphold”). Tick this only after you have checked the facts yourself.</span></label> : null}
                        <div className="flex flex-wrap gap-3">
                          <button type="submit" name="decision" value="action" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-strong">Uphold report</button>
                          <button type="submit" name="decision" value="dismiss" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Dismiss</button>
                        </div>
                      </ActionForm>
                    </div>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="No reports here" description="No reports match this filter." />}
      <Pagination basePath="/admin/account-reports" page={result.page} pageCount={result.pageCount} params={{ status, category }} />
    </main>
  );
}
