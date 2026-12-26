import type { Metadata } from "next";
import { reviewUnlock } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Avatar, Badge, Breadcrumb, EmptyState, Icon, Notice, PageHeader, Panel, inputClass, labelClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate, formatPKR } from "@/lib/format";
import { hireTypeLabels, listPendingUnlockRequests, listRecentReplacements } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Contact unlocks" };

export default async function AdminUnlocksPage() {
  await requireUser(["ADMIN"]);
  const [requests, replacements] = await Promise.all([listPendingUnlockRequests(), listRecentReplacements()]);

  return (
    <main className={`${workspaceMain} max-w-6xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Contact unlock payments" }]} />
      <PageHeader eyebrow="Operations" title="Contact unlock payments" description="Employers who chose to pay the service fee by transfer. Card payments are confirmed automatically and never appear here." />
      <Notice tone="warning" title="Confirm only after the money has arrived" className="mb-6">
        Confirming shows the worker&apos;s name, phone number and email to the employer immediately, and it cannot be taken back.
      </Notice>
      <Panel
        title="Waiting for review"
        description="Oldest first. Check the reference against your bank or wallet statement."
        icon="wallet"
        flush
        action={requests.length ? <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">{requests.length} waiting</span> : null}
      >
        {requests.length ? (
          <ul className="divide-y divide-line">
            {requests.map((request) => (
              <li key={request.id} data-unlock-request={request.id} className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={request.employer.employerProfile?.companyName ?? request.employer.fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{request.employer.employerProfile?.companyName ?? request.employer.fullName}</p>
                      <p className="mt-0.5 break-all text-sm text-slate-600">{request.employer.fullName} · {request.employer.email}</p>
                      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-slate-500"><Icon name="user" className="h-3.5 w-3.5" />For worker: {request.candidate.candidateProfile?.headline ?? "profile without a headline"}</p>
                    </div>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="text-xl font-semibold text-slate-950 tabular-nums">{formatPKR(request.amount)}</p>
                    <p className="mt-1"><Badge tone="slate">{hireTypeLabels[request.hireType].worker}</Badge></p>
                    <p className="mt-1.5 text-[13px] text-slate-500">Requested {formatDate(request.createdAt, true)}</p>
                  </div>
                </div>
                <dl className="mt-4 rounded-lg border border-brand-soft-strong bg-brand-soft px-4 py-3 text-sm">
                  <dt className="text-[13px] text-slate-600">Reference the employer gave</dt>
                  <dd className="mt-0.5 break-all font-mono font-semibold text-brand-deep">{request.requestedReference ?? "none provided"}</dd>
                </dl>
                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <ActionForm action={reviewUnlock} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="unlockId" value={request.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="block min-w-0">
                      <span className={labelClass}>Confirmed payment reference</span>
                      <input name="paymentReference" required minLength={3} maxLength={100} defaultValue={request.requestedReference ?? ""} placeholder="External transaction ID" className={inputClass} />
                    </label>
                    <SubmitButton pendingLabel="Unlocking…">Confirm and unlock</SubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewUnlock} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-line p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="unlockId" value={request.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <label className="block min-w-0">
                      <span className={labelClass}>Reason (shown to the employer)</span>
                      <input name="note" required maxLength={500} placeholder="e.g. Payment not received" className={inputClass} />
                    </label>
                    <ConfirmSubmitButton title="Reject this payment?" message="The employer will see your reason and can try again." confirmLabel="Reject">Reject</ConfirmSubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><EmptyState title="Nothing waiting" description="Transfer payments for contact unlocks appear here. Card payments are confirmed automatically." /></div>
        )}
      </Panel>

      <Panel title="Free replacements used" description="Each paid salaried hiring allows two replacements at no charge. The employer's reason is recorded so misuse can be spotted." icon="users" flush className="mt-8">
        {replacements.length ? (
          <ul className="divide-y divide-line text-sm">
            {replacements.map((item) => (
              <li key={item.id} className="px-5 py-4 sm:px-6">
                <p className="font-semibold text-slate-900">{item.employer.employerProfile?.companyName ?? item.employer.fullName} <span className="break-all font-normal text-slate-500">· {item.employer.email}</span></p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-600">
                  <span>{item.replaces?.candidate.candidateProfile?.headline ?? "Earlier worker"}</span>
                  <Icon name="arrow-right" className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-medium text-slate-900">{item.candidate.candidateProfile?.headline ?? "New worker"}</span>
                  <span className="text-slate-500">· {item.reviewNote} · {formatDate(item.unlockedAt, true)}</span>
                </p>
                <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-slate-700"><span className="text-[13px] text-slate-500">Reason given: </span>{item.replacementReason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-5 text-sm text-slate-500 sm:px-6">No replacements have been used yet.</p>
        )}
      </Panel>
    </main>
  );
}
