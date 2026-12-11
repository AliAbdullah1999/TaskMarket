import type { Metadata } from "next";
import Link from "next/link";
import { reviewMessageReport } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { listOpenMessageReports } from "@/lib/services/moderation";

export const metadata: Metadata = { title: "Message reports" };

const roleLabel = (userType: string) => (userType === "EMPLOYER" ? "Employer" : "Candidate");

export default async function AdminReportsPage() {
  const user = await requireUser(["ADMIN"]);
  const reports = await listOpenMessageReports(user);

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand">← Admin console</Link>
      <PageHeader
        eyebrow="Operations"
        title="Message reports"
        description="Messages that a member reported, oldest first. You see only the reported message, not the rest of the conversation. Every decision is logged."
      />
      {reports.length === 0 ? (
        <EmptyState title="No open reports" description="Reports appear here when a candidate or employer reports a message." />
      ) : (
        <ul className="space-y-4">
          {reports.map((report) => {
            const { message } = report;
            return (
              <li key={report.id} data-report-id={report.id} className="rounded-xl border border-line bg-white shadow-card p-5 shadow-xs sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Reported {formatDate(report.createdAt, true)} · about <Link href={`/jobs/${message.application.job.id}`} className="text-brand hover:underline">{message.application.job.title}</Link></span>
                  {message.sender.status !== "ACTIVE" ? <Badge tone="red">sender {message.sender.status.toLowerCase()}</Badge> : null}
                </div>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Message from {message.sender.fullName} ({roleLabel(message.sender.userType)}), sent {formatDate(message.createdAt, true)}
                </p>
                <p className="mt-1 whitespace-pre-line break-words rounded-lg bg-surface-muted p-3 text-sm leading-6 text-slate-900">{message.body}</p>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Reported by {report.reporter.fullName} ({roleLabel(report.reporter.userType)})
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{report.reason}</p>
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                  <ActionForm action={reviewMessageReport}>
                    <input type="hidden" name="reportId" value={report.id} />
                    <input type="hidden" name="decision" value="remove" />
                    <ConfirmSubmitButton title="Remove this message?" message="Neither participant will be able to read it any more. This cannot be undone." confirmLabel="Remove message">
                      Remove message
                    </ConfirmSubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewMessageReport}>
                    <input type="hidden" name="reportId" value={report.id} />
                    <input type="hidden" name="decision" value="dismiss" />
                    <SubmitButton variant="secondary" pendingLabel="Saving…">Dismiss report</SubmitButton>
                  </ActionForm>
                  <Link href={`/admin/accounts?q=${encodeURIComponent(message.sender.email)}`} className="text-sm font-semibold text-brand hover:underline">Sender’s account →</Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
