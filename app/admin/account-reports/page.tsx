import type { Metadata } from "next";
import { closeReport, noteOnReport, takeReport } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Pagination, pageParam } from "@/components/pagination";
import Link from "next/link";
import { Badge, Breadcrumb, EmptyState, Field, Icon, PageHeader, buttonClass, filterBarClass, inputClass, labelClass, linkClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { EMPLOYER_REPORT_CATEGORIES, WORKER_REPORT_CATEGORIES, listAbuseReports, reportCategoryLabels, reportStatusMeta } from "@/lib/services/moderation";

export const metadata: Metadata = { title: "Reports" };

type Person = { fullName: string; email: string; phone: string | null; userType: string; status: string; city: string | null; businessName: string | null; createdAt: Date };

function PersonBlock({ title, person, signals }: { title: string; person: Person; signals: string[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-[13px] font-semibold text-brand">{title}</p>
      <p className="mt-1.5 text-sm font-semibold text-slate-900">{person.businessName ?? person.fullName} <span className="font-normal text-slate-500">· {person.userType === "EMPLOYER" ? "Employer" : "Worker"}</span></p>
      <p className="mt-0.5 break-words text-[13px] leading-5 text-slate-600">{person.email}{person.phone ? ` · ${person.phone}` : ""}{person.city ? ` · ${person.city}` : ""} · joined {formatDate(person.createdAt)}</p>
      {person.status !== "ACTIVE" ? <p className="mt-1.5"><Badge tone="red">{person.status === "SUSPENDED" ? "Suspended" : person.status}</Badge></p> : null}
      {signals.length ? <ul className="mt-2.5 space-y-1 text-[13px] leading-5 text-amber-900">{signals.map((signal) => <li key={signal} className="flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 ring-1 ring-inset ring-amber-200"><Icon name="alert" className="mt-0.5 h-3.5 w-3.5 text-amber-700" />{signal}</li>)}</ul> : null}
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
    <main className={`${workspaceMain} max-w-5xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Reports about accounts" }]} />
      <PageHeader eyebrow="Trust and safety" title="Reports about accounts" description="A report is a request to look, not proof. Nothing is suspended automatically: suspending an account is your decision, and it is recorded in the audit log with your reason." />
      <form className={`${filterBarClass} grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end`}>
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
        <div className="flex items-center gap-3">
          <button type="submit" className={buttonClass.primary}>Filter</button>
          {status || category ? <Link href="/admin/account-reports" className={linkClass}>Clear</Link> : null}
        </div>
      </form>
      {result.items.length ? (
        <ul className="space-y-6">
          {result.items.map((report) => {
            const open = report.status === "OPEN" || report.status === "IN_REVIEW";
            return (
              <li key={report.id}>
                <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-brand-subtle px-5 py-3.5 sm:px-6">
                    <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-950"><Icon name="flag" className="text-brand" />{reportCategoryLabels[report.category]}</h2>
                    <Badge tone={reportStatusMeta[report.status].tone}>{reportStatusMeta[report.status].label}</Badge>
                  </div>
                  <div className="p-5 sm:p-6">
                  <p className="text-[13px] text-slate-500">Sent {formatDate(report.createdAt, true)}{report.assignedTo ? ` · assigned to ${report.assignedTo.fullName}` : ""}{report.resolvedAt ? ` · closed ${formatDate(report.resolvedAt, true)}${report.resolvedBy ? ` by ${report.resolvedBy.fullName}` : ""}` : ""}</p>
                  <p className="mt-3 whitespace-pre-line rounded-lg border-l-[3px] border-brand bg-surface-muted px-4 py-3 text-sm leading-6 text-slate-800">{report.details}</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <PersonBlock title="Reported account" person={report.subject} signals={report.subjectSignals} />
                    <PersonBlock title="Reported by" person={report.reporter} signals={report.reporterSignals} />
                  </div>
                  {report.resolutionNote ? <p className="mt-4 text-sm text-slate-700"><strong>Decision note:</strong> {report.resolutionNote}</p> : null}
                  <div className="mt-4 border-t border-line pt-4">
                    <h3 className="text-sm font-semibold text-slate-900">Internal notes</h3>
                    {report.notes.length ? (
                      <ul className="mt-2 space-y-2">{report.notes.map((note) => <li key={note.id} className="text-sm leading-6 text-slate-800"><span className="text-[13px] text-slate-500">{note.author.fullName} · {formatDate(note.createdAt, true)}</span><br /><span className="whitespace-pre-line">{note.body}</span></li>)}</ul>
                    ) : <p className="mt-1 text-sm text-slate-500">None yet.</p>}
                    <ActionForm action={noteOnReport} resetOnSuccess className="mt-3 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="reportId" value={report.id} />
                      <label className="block min-w-0 flex-1"><span className="sr-only">Internal note</span><input name="body" required minLength={2} maxLength={1000} placeholder="Add an internal note (never shown to members)" className={inputClass} /></label>
                      <SubmitButton variant="secondary" className="min-h-11 px-4">Add note</SubmitButton>
                    </ActionForm>
                  </div>
                  {open ? (
                    <div className="mt-5 rounded-lg border border-brand-soft-strong bg-brand-subtle p-4 sm:p-5">
                      <h3 className="mb-3 text-sm font-semibold text-slate-900">Decision</h3>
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
                          <button type="submit" name="decision" value="action" className={buttonClass.primary}>Uphold report</button>
                          <button type="submit" name="decision" value="dismiss" className={buttonClass.secondary}>Dismiss</button>
                        </div>
                      </ActionForm>
                    </div>
                  ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="No reports here" description="No reports match this filter." />}
      <Pagination basePath="/admin/account-reports" page={result.page} pageCount={result.pageCount} params={{ status, category }} />
    </main>
  );
}
