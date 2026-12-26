import type { Metadata } from "next";
import Link from "next/link";
import { requestVerification, withdrawVerificationRequest } from "@/app/actions/verification";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ImageFileInput } from "@/components/image-file-input";
import { Badge, Field, Icon, type IconName, Notice, PageHeader, Panel, inputClass, labelClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { verificationRetentionDays } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatFileSize } from "@/lib/services/cv";
import { type VerificationState, WORKER_VERIFICATION_KINDS, documentRoleLabels, listMyVerifications, verificationKindLabels, verificationStatusMeta } from "@/lib/services/verification";

export const metadata: Metadata = { title: "Verification" };

type Kind = keyof typeof verificationKindLabels;
const kindIcon: Record<Kind, IconName> = { IDENTITY: "user", MOBILE: "phone", SKILL: "briefcase", EXPERIENCE: "clock", EMPLOYER: "building" };

function FileField({ label, name, required, imageOnly }: { label: string; name: string; required?: boolean; imageOnly?: boolean }) {
  return (
    <div>
      <span className={labelClass}>{label}</span>
      <ImageFileInput name={name} required={required} accept={imageOnly ? "image/jpeg,image/png,image/webp" : undefined} />
    </div>
  );
}

function KindFields({ kind, phone, employer }: { kind: Kind; phone: string | null; employer: { companyName: string; employerKind: string } | null }) {
  if (kind === "IDENTITY") {
    return (
      <>
        <Field label="CNIC number" hint="13 digits, with or without dashes. It is stored encrypted, shown only to the reviewer, and deleted after the review.">
          <input name="cnic" required inputMode="numeric" autoComplete="off" maxLength={15} placeholder="35202-1234567-1" className={`${inputClass} max-w-xs`} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <FileField label="CNIC front" name="cnicFront" required />
          <FileField label="CNIC back" name="cnicBack" required />
        </div>
        <FileField label="A clear photo of you holding your CNIC" name="selfie" required imageOnly />
      </>
    );
  }
  if (kind === "MOBILE") {
    return phone
      ? <p className="rounded-lg border border-line bg-surface-muted p-3 text-sm leading-6 text-slate-700">We will call <strong>{phone}</strong> during working hours to confirm the number reaches you. No documents are needed. If the number is wrong, change it in <Link href="/account" className="font-semibold text-brand hover:underline">Account settings</Link> first.</p>
      : <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Add your mobile number in <Link href="/account" className="font-semibold underline">Account settings</Link> first.</p>;
  }
  if (kind === "SKILL") {
    return (
      <>
        <Field label="Which skill is the document for?" hint="For example: Electrician, DAE Electrical, LTV driving licence">
          <input name="statement" required minLength={3} maxLength={600} className={inputClass} />
        </Field>
        <FileField label="Certificate, licence or training record" name="supporting" required />
      </>
    );
  }
  if (kind === "EXPERIENCE") {
    return (
      <>
        <Field label="Describe the experience" hint="Where you worked, what you did and for how long. If you have no letter, give the name and phone number of someone our team can ask.">
          <textarea name="statement" required minLength={20} maxLength={600} rows={4} className={inputClass} />
        </Field>
        <FileField label="Experience letter (optional)" name="supporting" />
      </>
    );
  }
  return (
    <>
      <fieldset>
        <legend className={labelClass}>You hire as</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["INDIVIDUAL", "An individual or household", "No registration is needed"], ["REGISTERED_BUSINESS", "A registered business", "A registration document is needed"]] as const).map(([value, title, detail]) => (
            <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-300 bg-surface p-3.5 text-sm hover:border-brand has-checked:border-brand has-checked:bg-brand-soft has-checked:ring-1 has-checked:ring-brand">
              <input type="radio" name="employerKind" value={value} required defaultChecked={(employer?.employerKind ?? "INDIVIDUAL") === value} className="mt-1 h-4 w-4 accent-brand" />
              <span><strong className="block text-slate-900">{title}</strong><span className="text-slate-600">{detail}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name, or your name"><input name="businessName" required minLength={2} maxLength={120} defaultValue={employer?.companyName ?? ""} className={inputClass} /></Field>
        <Field label="Registration number" hint="SECP, NTN or similar. Registered businesses only."><input name="registrationNumber" maxLength={60} className={inputClass} /></Field>
        <Field label="Person responsible for this account"><input name="representativeName" required minLength={2} maxLength={100} className={inputClass} /></Field>
        <Field label="Their role" hint="For example: Owner, HR manager"><input name="representativeRole" maxLength={80} className={inputClass} /></Field>
        <Field label="Phone number our team can call"><input name="contactPhone" required inputMode="tel" maxLength={18} placeholder="03001234567" className={inputClass} /></Field>
      </div>
      <FileField label="Registration certificate or official document (registered businesses)" name="supporting" />
      <Field label="Anything else our team should know (optional)"><textarea name="statement" maxLength={600} rows={2} className={inputClass} /></Field>
    </>
  );
}

export default async function VerificationPage() {
  const user = await requireUser(["CANDIDATE", "EMPLOYER"]);
  const kinds: readonly Kind[] = user.userType === "EMPLOYER" ? ["EMPLOYER"] : WORKER_VERIFICATION_KINDS;
  const [requests, employer] = await Promise.all([
    listMyVerifications(user),
    user.userType === "EMPLOYER" ? prisma.employerProfile.findUnique({ where: { userId: user.id }, select: { companyName: true, employerKind: true } }) : null,
  ]);
  const worker = user.userType === "CANDIDATE";

  return (
    <main className={`${workspaceMain} max-w-6xl`}>
      <PageHeader
        eyebrow="Verification"
        title={worker ? "Checks by our team" : "Verify your business"}
        description={worker
          ? "Each check is done by a person on our team, not by a computer. A badge appears on your profile only after the check is approved."
          : "Our team checks who is hiring. Individuals and small employers can be verified too: only a registered business has to show a registration."}
      />
      {!user.emailVerifiedAt ? <Notice tone="warning" className="mb-6">Confirm your email address first. Verification requests can be sent once it is confirmed.</Notice> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <aside className="space-y-5 lg:sticky lg:top-24 lg:order-2">
        <Panel title="Your checks" flush>
          <ul className="divide-y divide-line">
            {kinds.map((kind) => {
              const latest = requests.find((request) => request.kind === kind);
              const meta = verificationStatusMeta[latest ? latest.status : "NOT_SUBMITTED"];
              return (
                <li key={kind}>
                  <a href={`#${kind.toLowerCase()}`} className="flex min-h-12 items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-brand-subtle">
                    <span className="flex items-center gap-2.5 font-medium text-slate-900"><Icon name={kindIcon[kind]} className="text-brand" />{verificationKindLabels[kind].name}</span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </a>
                </li>
              );
            })}
          </ul>
        </Panel>
      <Notice tone="info" title="How your documents are handled">
        Files you upload here are private. Only you and the administrator reviewing your request can open them, and every time an administrator opens one it is recorded. {worker ? "Employers never see your CNIC, your documents or your CNIC number." : "Workers and other employers never see them."} The files and the CNIC number are deleted {verificationRetentionDays()} days after the review; the result of the check is kept.
      </Notice>
      </aside>
      <div className="min-w-0 space-y-6 lg:order-1">
        {kinds.map((kind) => {
          const mine = requests.filter((request) => request.kind === kind);
          const latest = mine[0];
          const state: VerificationState = latest ? latest.status : "NOT_SUBMITTED";
          const meta = verificationStatusMeta[state];
          const canSend = state === "NOT_SUBMITTED" || state === "REJECTED" || state === "EXPIRED";
          return (
            <Panel key={kind} id={kind.toLowerCase()} icon={kindIcon[kind]} title={verificationKindLabels[kind].name} description={verificationKindLabels[kind].detail} action={<Badge tone={meta.tone}>{meta.label}</Badge>}>
              {latest && state === "VERIFIED" ? <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"><Icon name="check" className="text-emerald-700" />Approved on {formatDate(latest.reviewedAt)}.{latest.expiresAt ? ` Valid until ${formatDate(latest.expiresAt)}.` : ""}</p> : null}
              {latest && (state === "REJECTED" || state === "EXPIRED") && latest.reviewNote ? <Notice tone="warning" title={state === "REJECTED" ? "Why it was not approved" : "Why it no longer counts"}>{latest.reviewNote} You can send a new request below.</Notice> : null}
              {latest && (state === "PENDING" || state === "UNDER_REVIEW") ? (
                <div className="rounded-lg border border-brand-soft-strong bg-brand-soft p-4">
                  <p className="text-sm leading-6 text-slate-700">Sent on {formatDate(latest.createdAt, true)}. {state === "PENDING" ? "It is waiting for a reviewer." : "A reviewer is looking at it now."}</p>
                  {latest.cnicMasked ? <p className="mt-1 text-sm text-slate-700">CNIC: <span className="font-mono">{latest.cnicMasked}</span></p> : null}
                  {latest.documents.length ? (
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {latest.documents.map((document) => (
                        <li key={document.id}><a href={`/verification/file/${document.id}`} className="font-semibold text-brand hover:underline">{documentRoleLabels[document.role as keyof typeof documentRoleLabels] ?? "Document"}</a> <span className="text-[13px] text-slate-500">· {document.fileName} · {formatFileSize(document.sizeBytes)}</span></li>
                      ))}
                    </ul>
                  ) : null}
                  {state === "PENDING" ? (
                    <ActionForm action={withdrawVerificationRequest} className="mt-4">
                      <input type="hidden" name="requestId" value={latest.id} />
                      <ConfirmSubmitButton title="Withdraw this request?" message="The request and the files you uploaded for it are deleted. You can send a new one at any time." confirmLabel="Withdraw">Withdraw request</ConfirmSubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              ) : null}
              {canSend ? (
                <ActionForm action={requestVerification} resetOnSuccess className={`space-y-4 ${latest && (state === "REJECTED" || state === "EXPIRED") && latest.reviewNote ? "mt-5 border-t border-line pt-5" : ""}`}>
                  <input type="hidden" name="kind" value={kind} />
                  <KindFields kind={kind} phone={user.phone} employer={employer} />
                  {kind !== "MOBILE" ? <p className="text-[13px] leading-5 text-slate-500">Photos (JPEG, PNG, WebP) or PDF, up to 2 MB each and 4 MB together.</p> : null}
                  {kind !== "MOBILE" || user.phone ? <div className="flex justify-end"><SubmitButton pendingLabel="Sending…">Send for review</SubmitButton></div> : null}
                </ActionForm>
              ) : null}
            </Panel>
          );
        })}
      </div>
      </div>
      {requests.length ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-slate-950">History</h2>
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm sm:px-6">
                <span><strong className="text-slate-900">{verificationKindLabels[request.kind].name}</strong> <span className="text-slate-500">· sent {formatDate(request.createdAt)}{request.reviewedAt ? ` · reviewed ${formatDate(request.reviewedAt)}` : ""}{request.documentsPurgedAt ? " · documents deleted" : ""}</span></span>
                <Badge tone={verificationStatusMeta[request.status].tone}>{verificationStatusMeta[request.status].label}</Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
