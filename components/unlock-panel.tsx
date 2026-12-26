import Link from "next/link";
import { cancelUnlock, payUnlock, replaceUnlock, requestUnlock } from "@/app/actions/unlocks";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ContactActions } from "@/components/contact-actions";
import { Card, Field, Icon, Notice, inputClass } from "@/components/ui";
import { formatDate, formatPKR } from "@/lib/format";
import { MAX_REPLACEMENTS, hireTypeLabels } from "@/lib/services/unlocks";

type Unlock = { id: string; status: string; hireType: "DAILY_WAGE" | "SALARIED"; amount: number; viaTransfer: boolean; requestedReference: string | null; reviewNote: string | null; createdAt: Date } | null;
type Contact = { fullName: string; email: string; phone: string | null; city: string | null; candidateCv: { fileName: string } | null } | null;

type WorkType = "DAILY_WAGE" | "SALARIED";
type Hiring = { id: string; workerName: string; unlockedAt: Date | null; left: number };

/** The fee for this worker. It follows the worker's category and the employer's plan; there is nothing to choose. */
function FeeLine({ workType, fee }: { workType: WorkType; fee: number }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-soft-strong bg-brand-soft px-4 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-brand-ink">{hireTypeLabels[workType].worker}</span>
        <span className="block text-[13px] leading-5 text-slate-700">{workType === "SALARIED" ? `Service fee per hiring, with ${MAX_REPLACEMENTS} free replacements` : "Service fee for this worker"}</span>
      </span>
      <span data-unlock-fee className="text-xl font-semibold text-slate-950 tabular-nums">{formatPKR(fee)}</span>
    </div>
  );
}

/**
 * The right-hand card on a worker's profile: their contact details once unlocked,
 * otherwise the ways to pay the service fee.
 */
export function UnlockPanel({ profileId, unlock, contact, payOnline, paymentInstructions, workType, fee, replaceable = [] }: { profileId: string; unlock: Unlock; contact: Contact; payOnline: boolean; paymentInstructions?: string; workType: WorkType; /** Null when the employer's plan does not cover this worker's category. */ fee: number | null; replaceable?: Hiring[] }) {
  if (contact) {
    return (
      <Card className="!border-emerald-200">
        <p data-contact-unlocked className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200"><Icon name="check" className="h-3.5 w-3.5" />Contact details unlocked</p>
        <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">{contact.fullName}</h2>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex items-center gap-3">
            <Icon name="phone" className="h-[18px] w-[18px] text-slate-400" />
            <dt className="sr-only">Mobile number</dt>
            <dd>{contact.phone ? <a href={`tel:${contact.phone}`} className="font-semibold text-brand hover:underline">{contact.phone}</a> : <span className="text-slate-500">No mobile number on file</span>}</dd>
          </div>
          <div className="flex items-center gap-3">
            <Icon name="mail" className="h-[18px] w-[18px] text-slate-400" />
            <dt className="sr-only">Email</dt>
            <dd className="min-w-0"><a href={`mailto:${contact.email}`} className="break-all font-semibold text-brand hover:underline">{contact.email}</a></dd>
          </div>
          {contact.candidateCv ? (
            <div className="flex items-center gap-3">
              <Icon name="file" className="h-[18px] w-[18px] text-slate-400" />
              <dt className="sr-only">CV</dt>
              <dd className="min-w-0"><a href={`/contacts/${profileId}/cv`} className="break-all font-semibold text-brand hover:underline">Download CV</a></dd>
            </div>
          ) : null}
        </dl>
        <ContactActions phone={contact.phone} email={contact.email} />
        <p className="mt-5 border-t border-line pt-4 text-[13px] leading-5 text-slate-500">
          Contact this worker directly. Wages, terms and the hiring decision are between the two of you; the platform takes no part in them.
        </p>
      </Card>
    );
  }

  if (unlock?.status === "PENDING" && unlock.viaTransfer) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-slate-950">Payment awaiting confirmation</h2>
        <Notice tone="warning" className="mt-4">
          You asked to unlock this worker on {formatDate(unlock.createdAt)} for {formatPKR(unlock.amount)} ({hireTypeLabels[unlock.hireType].name.toLowerCase()})
          {unlock.requestedReference ? `, reference ${unlock.requestedReference}` : ""}. The contact details appear here once our team confirms the payment.
        </Notice>
        <ActionForm action={cancelUnlock} className="mt-4">
          <input type="hidden" name="unlockId" value={unlock.id} />
          <input type="hidden" name="profileId" value={profileId} />
          <ConfirmSubmitButton title="Cancel this request?" message="Your request to unlock this worker will be withdrawn. You can start again at any time." confirmLabel="Cancel request">Cancel request</ConfirmSubmitButton>
        </ActionForm>
      </Card>
    );
  }

  if (fee === null) {
    return (
      <Card>
        <h2 className="text-lg font-semibold text-slate-950">Not included in your plan</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">This is a {hireTypeLabels[workType].worker.toLowerCase()}. Your plan covers daily-wage workers only.</p>
        <Link href="/pricing" className="mt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand hover:underline">See Pro and Business<Icon name="arrow-right" /></Link>
      </Card>
    );
  }

  return (
    <Card className="!border-brand/40">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand text-white"><Icon name="lock" className="h-5 w-5" /></span>
        <div>
          <h2 className="text-lg font-semibold text-slate-950">Unlock contact details</h2>
          <p className="text-[13px] text-slate-600">Covered by your plan. One fee, charged once for this worker.</p>
        </div>
      </div>
      {/* What is behind the lock, so the employer knows exactly what the fee opens. */}
      <ul aria-label="Hidden until you unlock" className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface-muted text-sm">
        {([["user", "Full name"], ["phone", "Mobile number"], ["mail", "Email address"], ["file", "CV, if the worker added one"]] as const).map(([icon, label]) => (
          <li key={label} className="flex items-center gap-3 px-3.5 py-2.5">
            <Icon name={icon} className="h-4 w-4 text-slate-400" />
            <span className="text-slate-700">{label}</span>
            <span aria-hidden="true" className="ml-auto select-none tracking-[0.2em] text-slate-300">•••••••</span>
            <Icon name="lock" className="h-3.5 w-3.5 text-slate-400" />
          </li>
        ))}
      </ul>
      {unlock?.status === "REJECTED" ? <Notice tone="error" title="Your last payment could not be confirmed" className="mt-4">{unlock.reviewNote ?? "Please try again."}</Notice> : null}

      {replaceable.length ? (
        <ActionForm action={replaceUnlock} className="mt-5 space-y-4 rounded-lg border border-brand-soft-strong bg-brand-subtle p-4">
          <input type="hidden" name="profileId" value={profileId} />
          <div>
            <p className="text-sm font-semibold text-slate-900">Replacing a worker you already hired?</p>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">Each salaried hiring includes {MAX_REPLACEMENTS} free replacements. Use one here and pay nothing for this worker.</p>
          </div>
          <Field label="Hiring to replace">
            <select name="hiringId" required defaultValue="" className={inputClass}>
              <option value="" disabled>Choose the worker being replaced</option>
              {replaceable.map((hiring) => <option key={hiring.id} value={hiring.id}>{hiring.workerName} · hired {formatDate(hiring.unlockedAt)} · {hiring.left} left</option>)}
            </select>
          </Field>
          <Field label="Reason for the replacement" hint="For example: the worker did not join, or left in the first week.">
            <textarea name="reason" required minLength={10} maxLength={500} rows={3} className={inputClass} />
          </Field>
          <ConfirmSubmitButton title="Use a free replacement?" message="This uses one of the two free replacements of that hiring and unlocks this worker's contact details at no charge." confirmLabel="Use replacement" variant="primary">Use a free replacement</ConfirmSubmitButton>
        </ActionForm>
      ) : null}
      {replaceable.length ? <p className="mt-5 text-sm font-semibold text-slate-800">Or pay for a new hiring</p> : null}

      {payOnline ? (
        <ActionForm action={payUnlock} className="mt-5 space-y-4">
          <input type="hidden" name="profileId" value={profileId} />
          <FeeLine workType={workType} fee={fee} />
          <SubmitButton className="w-full" pendingLabel="Opening secure payment…">Pay {formatPKR(fee)} by card and unlock</SubmitButton>
          <p className="text-[13px] leading-5 text-slate-500">You pay on the secure page of our payment provider, Safepay. The name, mobile number, email and CV appear here as soon as the payment is confirmed.</p>
        </ActionForm>
      ) : null}

      <details className={payOnline ? "mt-5 border-t border-line pt-4" : "mt-5"} open={!payOnline}>
        <summary className={`cursor-pointer text-sm font-semibold text-brand ${payOnline ? "" : "hidden"}`}>Pay by bank transfer, JazzCash or Easypaisa instead</summary>
        <ActionForm action={requestUnlock} className={`space-y-4 ${payOnline ? "mt-4" : ""}`}>
          <input type="hidden" name="profileId" value={profileId} />
          <FeeLine workType={workType} fee={fee} />
          {paymentInstructions ? <Notice title="How to pay"><p className="whitespace-pre-line">{paymentInstructions}</p></Notice> : <p className="text-sm leading-6 text-slate-600">After you submit, our team will contact you with payment instructions.</p>}
          <p className="text-[13px] leading-5 text-slate-500">With a transfer, the contact details open once our team has confirmed your payment.</p>
          <Field label="Payment reference (optional)" hint="If you have already paid, enter the transaction ID.">
            <input name="reference" maxLength={100} placeholder="e.g. TRX-12345678" className={inputClass} />
          </Field>
          <SubmitButton variant={payOnline ? "secondary" : "primary"} className="w-full" pendingLabel="Submitting…">Request unlock for {formatPKR(fee)}</SubmitButton>
        </ActionForm>
      </details>

      <p className="mt-5 border-t border-line pt-4 text-[13px] leading-5 text-slate-500">
        You are never charged twice for the same worker. The fee follows the worker&apos;s category and your plan. Wages and terms are agreed directly between you and the worker. See <Link href="/pricing" className="font-semibold text-brand hover:underline">pricing</Link>.
      </p>
    </Card>
  );
}
