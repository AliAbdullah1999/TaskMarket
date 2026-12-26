import type { Metadata } from "next";
import { reviewUnlock } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Badge, Card, EmptyState, PageHeader, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate, formatPKR } from "@/lib/format";
import { hireTypeLabels, listPendingUnlockRequests, listRecentReplacements } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Contact unlocks" };

export default async function AdminUnlocksPage() {
  await requireUser(["ADMIN"]);
  const [requests, replacements] = await Promise.all([listPendingUnlockRequests(), listRecentReplacements()]);

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Operations" title="Contact unlock payments" description="Employers who chose to pay the service fee by transfer. Confirm only after the money has arrived in your account; the worker's contact details are shown to the employer immediately." />
      {requests.length ? (
        <Card className="p-5 sm:p-7">
          <ul className="divide-y divide-slate-100">
            {requests.map((request) => (
              <li key={request.id} data-unlock-request={request.id} className="py-5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{request.employer.employerProfile?.companyName ?? request.employer.fullName}</p>
                    <p className="mt-0.5 break-all text-sm text-slate-600">{request.employer.fullName} · {request.employer.email}</p>
                    <p className="mt-1 text-xs text-slate-500">For worker: {request.candidate.candidateProfile?.headline ?? "profile without a headline"}</p>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="font-semibold text-slate-900 tabular-nums">{formatPKR(request.amount)}</p>
                    <Badge tone="slate">{hireTypeLabels[request.hireType].worker}</Badge>
                    <p className="mt-1 text-xs text-slate-500">Requested {formatDate(request.createdAt, true)}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">Employer&apos;s reference: <span className="font-medium text-slate-700">{request.requestedReference ?? "none provided"}</span></p>
                <div className="mt-4 grid gap-4 rounded-lg bg-slate-50 p-4 xl:grid-cols-2">
                  <ActionForm action={reviewUnlock} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="unlockId" value={request.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="block min-w-0 text-xs font-medium text-slate-600">
                      Confirmed payment reference
                      <input name="paymentReference" required minLength={3} maxLength={100} defaultValue={request.requestedReference ?? ""} placeholder="External transaction ID" className={`${inputClass} mt-1`} />
                    </label>
                    <SubmitButton pendingLabel="Unlocking…">Confirm and unlock</SubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewUnlock} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="unlockId" value={request.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <label className="block min-w-0 text-xs font-medium text-slate-600">
                      Reason (shown to the employer)
                      <input name="note" required maxLength={500} placeholder="e.g. Payment not received" className={`${inputClass} mt-1`} />
                    </label>
                    <ConfirmSubmitButton title="Reject this payment?" message="The employer will see your reason and can try again." confirmLabel="Reject">Reject</ConfirmSubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState title="Nothing waiting" description="Transfer payments for contact unlocks appear here. Card payments are confirmed automatically." />
      )}

      <Card className="mt-8 p-5 sm:p-7">
        <h2 className="text-lg font-semibold tracking-tight text-slate-950">Free replacements used</h2>
        <p className="mt-1 text-sm text-slate-500">Each paid salaried hiring allows two replacements at no charge. The employer&apos;s reason is recorded so misuse can be spotted.</p>
        {replacements.length ? (
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {replacements.map((item) => (
              <li key={item.id} className="py-3.5">
                <p className="font-semibold text-slate-900">{item.employer.employerProfile?.companyName ?? item.employer.fullName} <span className="font-normal text-slate-500">· {item.employer.email}</span></p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {item.replaces?.candidate.candidateProfile?.headline ?? "Earlier worker"} → {item.candidate.candidateProfile?.headline ?? "New worker"} · {item.reviewNote} · {formatDate(item.unlockedAt, true)}
                </p>
                <p className="mt-1 text-slate-700">Reason: {item.replacementReason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No replacements have been used yet.</p>
        )}
      </Card>
    </main>
  );
}
