import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { decideVerification } from "@/app/actions/verification";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Breadcrumb, Field, Icon, Notice, Panel, buttonClass, inputClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { verificationRetentionDays } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { formatFileSize } from "@/lib/services/cv";
import { documentRoleLabels, getVerificationForAdmin, verificationKindLabels, verificationStatusMeta } from "@/lib/services/verification";

export const metadata: Metadata = { title: "Review verification" };

const checks: Record<string, string> = {
  IDENTITY: "I compared the photo of the person with the CNIC, and the CNIC number with the card, and they match.",
  MOBILE: "I called this number and spoke to the account holder.",
  SKILL: "I read the document and it supports the skill claimed.",
  EXPERIENCE: "I read the letter or spoke to the reference, and it supports the experience claimed.",
  EMPLOYER: "I checked the details and spoke to the person responsible for this account.",
};

export default async function ReviewVerificationPage(props: PageProps<"/admin/verifications/[id]">) {
  const user = await requireUser(["ADMIN"]);
  const { id } = await props.params;
  const request = await getVerificationForAdmin(user, id);
  if (!request) notFound();
  const open = request.status === "PENDING" || request.status === "UNDER_REVIEW";
  const rows: [string, string | null | undefined][] = [
    ["Account", `${request.user.fullName} · ${request.user.email}`],
    ["Account type", request.user.userType === "EMPLOYER" ? "Employer" : "Worker"],
    ["Account status", request.user.status],
    ["City", request.user.city],
    ["Phone on the account", request.user.phone],
    ["Member since", formatDate(request.user.createdAt)],
    ["Worker profile", request.user.candidateProfile ? `${request.user.candidateProfile.headline ?? "No trade"} · ${request.user.candidateProfile.experienceYears ?? "?"} years · ${request.user.candidateProfile.skills.join(", ")}` : null],
    ["CNIC number", request.cnic],
    ["Number to call", request.kind === "MOBILE" ? request.phone : null],
    ["Hires as", request.employerKind === "REGISTERED_BUSINESS" ? "Registered business" : request.employerKind === "INDIVIDUAL" ? "Individual" : null],
    ["Business name", request.businessName],
    ["Registration number", request.registrationNumber],
    ["Representative", request.representativeName ? `${request.representativeName}${request.representativeRole ? ` (${request.representativeRole})` : ""}` : null],
    ["Contact phone", request.contactPhone],
    ["Member's statement", request.statement],
  ];

  return (
    <main className={`${workspaceMain} max-w-6xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Verification requests", href: "/admin/verifications" }, { label: verificationKindLabels[request.kind].name }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-brand">Trust and safety</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-tight text-slate-950 sm:text-[30px]">{verificationKindLabels[request.kind].name} verification</h1>
          <p className="mt-2 text-sm text-slate-600">{request.user.fullName} · sent {formatDate(request.createdAt, true)}{request.reviewedAt ? ` · decided ${formatDate(request.reviewedAt, true)}${request.reviewedBy ? ` by ${request.reviewedBy.fullName}` : ""}` : ""}</p>
        </div>
        <Badge tone={verificationStatusMeta[request.status].tone}>{verificationStatusMeta[request.status].label}</Badge>
      </div>
      {request.sameCnic.length ? (
        <Notice tone="warning" title="This CNIC was also submitted from another account" className="mt-5">
          <ul className="list-disc pl-5">{request.sameCnic.map((other, index) => <li key={index}>{other.user.fullName} · {other.user.email} · {verificationStatusMeta[other.status].label}</li>)}</ul>
        </Notice>
      ) : null}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Panel title="What was submitted" description="Details the member entered and what is on their account." icon="user" flush>
            <dl className="divide-y divide-line text-sm">
              {rows.filter((row) => row[1]).map(([label, value]) => (
                <div key={label} className="grid gap-1 px-5 py-3 sm:grid-cols-[190px_minmax(0,1fr)] sm:px-6"><dt className="text-slate-500">{label}</dt><dd className="whitespace-pre-line break-words font-medium text-slate-900">{value}</dd></div>
              ))}
            </dl>
          </Panel>
          <Panel title="Documents" description="Opening a document is recorded in the audit log. Do not download, copy or forward these files." icon="file">
            {request.documentsPurgedAt ? <p className="text-sm leading-6 text-slate-700">The files and the CNIC number were deleted on {formatDate(request.documentsPurgedAt)} under the {verificationRetentionDays()}-day retention policy.</p> : request.documents.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {request.documents.map((document) => (
                  <li key={document.id} className="flex items-start gap-3 rounded-lg border border-line p-3.5">
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Icon name="file" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{documentRoleLabels[document.role as keyof typeof documentRoleLabels] ?? "Document"}</span>
                      <span className="mt-0.5 block truncate text-[13px] text-slate-500">{document.fileName} · {formatFileSize(document.sizeBytes)}</span>
                      <a href={`/admin/verifications/file/${document.id}`} target="_blank" rel="noopener noreferrer" className={`${buttonClass.secondary} mt-2.5 !min-h-9 !px-3.5 text-[13px]`}>Open in a new tab</a>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-700">No documents were needed for this request.</p>}
          </Panel>
          {request.history.length ? (
            <Panel title="Earlier requests from this account" icon="clock" flush>
              <ul className="divide-y divide-line text-sm">
                {request.history.map((item) => (
                  <li key={item.id} className="px-5 py-3 sm:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/admin/verifications/${item.id}`} className="font-semibold text-brand hover:underline">{verificationKindLabels[item.kind].name} · {formatDate(item.createdAt)}</Link>
                      <Badge tone={verificationStatusMeta[item.status].tone}>{verificationStatusMeta[item.status].label}</Badge>
                    </div>
                    {item.reviewNote ? <p className="mt-1 text-[13px] text-slate-600">{item.reviewedBy?.fullName ?? "Reviewer"}: {item.reviewNote}</p> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <Panel title="Decision" description={open ? "Your decision is recorded with your name." : undefined} icon="shield" className="lg:sticky lg:top-24">
          {open ? (
            <>
              {request.status === "PENDING" ? (
                <ActionForm action={decideVerification} className="mb-5 border-b border-line pb-5">
                  <input type="hidden" name="requestId" value={request.id} />
                  <input type="hidden" name="decision" value="start" />
                  <input type="hidden" name="note" value="" />
                  <SubmitButton variant="secondary" className="min-h-10 w-full px-4">Mark as under review</SubmitButton>
                </ActionForm>
              ) : null}
              <ActionForm action={decideVerification} className="space-y-4">
                <input type="hidden" name="requestId" value={request.id} />
                <label className="flex items-start gap-3 rounded-lg border border-brand-soft-strong bg-brand-soft p-3.5 text-sm leading-6 text-slate-900"><input type="checkbox" name="confirmed" className="mt-1 h-4 w-4 shrink-0 accent-brand" /><span>{checks[request.kind]}</span></label>
                <Field label="Note" hint="Required to reject, and shown to the member. Optional when approving."><textarea name="note" rows={3} maxLength={500} className={inputClass} /></Field>
                <div className="flex flex-wrap gap-3">
                  <button type="submit" name="decision" value="approve" className={`${buttonClass.primary} flex-1`}>Approve</button>
                  <button type="submit" name="decision" value="reject" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-rose-200 bg-surface px-5 text-sm font-semibold text-rose-700 hover:bg-rose-50">Reject</button>
                </div>
              </ActionForm>
            </>
          ) : request.status === "VERIFIED" ? (
            <ActionForm action={decideVerification} className="space-y-4">
              <input type="hidden" name="requestId" value={request.id} />
              <input type="hidden" name="decision" value="revoke" />
              <p className="text-sm leading-6 text-slate-700">Approved{request.expiresAt ? ` until ${formatDate(request.expiresAt)}` : ""}. Withdraw it if it turns out to be wrong.</p>
              <Field label="Reason" hint="Shown to the member."><textarea name="note" required minLength={5} maxLength={500} rows={3} className={inputClass} /></Field>
              <SubmitButton variant="danger" className="min-h-10 w-full px-4">Withdraw verification</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-sm leading-6 text-slate-700">This request is closed.{request.reviewNote ? ` Note: ${request.reviewNote}` : ""} The member can send a new one.</p>
          )}
        </Panel>
      </div>
    </main>
  );
}
