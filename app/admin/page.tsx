import type { Metadata } from "next";
import Link from "next/link";
import { reviewSubscription } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Badge, Card, PageHeader, StatTile, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { expireLapsedMemberships } from "@/lib/entitlements";
import { formatDate, planLabels } from "@/lib/format";
import { countOpenAbuseReports } from "@/lib/services/moderation";
import { countOpenVerifications } from "@/lib/services/verification";

export const metadata: Metadata = { title: "Admin" };

const actionLabels: Record<string, string> = {
  MEMBERSHIP_APPROVED: "Approved membership",
  MEMBERSHIP_REJECTED: "Rejected membership",
  ACCOUNT_SUSPENDED: "Suspended account",
  ACCOUNT_REACTIVATED: "Reactivated account",
  CONTACT_UNLOCK_APPROVED: "Approved a contact unlock",
  CONTACT_UNLOCK_REJECTED: "Rejected a contact unlock",
  JOB_REMOVED: "Removed job listing",
  MESSAGE_REMOVED: "Removed a reported message",
  MESSAGE_REPORT_DISMISSED: "Dismissed a message report",
  VERIFICATION_REVIEW_STARTED: "Started a verification review",
  VERIFICATION_APPROVED: "Approved a verification",
  VERIFICATION_REJECTED: "Rejected a verification",
  VERIFICATION_REVOKED: "Withdrew a verification",
  VERIFICATION_DOCUMENT_VIEWED: "Opened a verification document",
  ABUSE_REPORT_ASSIGNED: "Took a report for review",
  ABUSE_REPORT_UPHELD: "Upheld a report",
  ABUSE_REPORT_DISMISSED: "Dismissed a report",
};

export default async function AdminPage() {
  await requireUser(["ADMIN"]);
  const now = new Date();
  await expireLapsedMemberships(prisma, now);

  const [openVerifications, openReports] = await Promise.all([countOpenVerifications(), countOpenAbuseReports()]);
  const [pending, candidateCount, employerCount, pendingUnlocks, unlockedContacts, activeMemberships, auditLog] = await Promise.all([
    prisma.subscription.findMany({
      where: { status: "REQUESTED" },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, fullName: true, email: true, userType: true, status: true } } },
    }),
    prisma.user.count({ where: { userType: "CANDIDATE" } }),
    prisma.user.count({ where: { userType: "EMPLOYER" } }),
    prisma.contactUnlock.count({ where: { status: "PENDING", viaTransfer: true } }),
    prisma.contactUnlock.count({ where: { status: "UNLOCKED" } }),
    prisma.subscription.count({
      where: { status: "ACTIVE", currentPeriodEnd: { gt: now }, OR: [{ currentPeriodStart: null }, { currentPeriodStart: { lte: now } }] },
    }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10, include: { admin: { select: { fullName: true } } } }),
  ]);

  // Members with a current membership of the same plan are renewals: approval extends from the current end date.
  const renewals = new Set(
    (
      await prisma.subscription.findMany({
        where: { userId: { in: pending.map((item) => item.userId) }, status: "ACTIVE", currentPeriodEnd: { gt: now } },
        select: { userId: true, plan: true },
      })
    ).map((item) => `${item.userId}:${item.plan}`),
  );

  return (
    <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Operations" title="Admin console" description="Platform activity at a glance. Approve plan requests and contact unlocks only after confirming payment in your external payment channel." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Workers" value={candidateCount.toLocaleString()} />
        <StatTile label="Employers" value={employerCount.toLocaleString()} />
        <StatTile label="Contacts unlocked" value={unlockedContacts.toLocaleString()} hint="Service fees paid" />
        <StatTile label="Unlocks to review" value={pendingUnlocks.toLocaleString()} hint="Paid by bank transfer" />
        <StatTile label="Plan requests" value={pending.length.toLocaleString()} />
        <StatTile label="Verifications to review" value={openVerifications.toLocaleString()} />
        <StatTile label="Open reports" value={openReports.toLocaleString()} />
        <StatTile label="Active memberships" value={activeMemberships.toLocaleString()} />
      </div>

      <Card className="mt-8 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Membership requests</h2>
          <div className="flex items-center gap-3">
            <Badge tone={pending.length ? "amber" : "slate"}>{pending.length} awaiting review</Badge>
            <Link href="/admin/memberships" className="text-sm font-semibold text-brand hover:underline">History →</Link>
          </div>
        </div>
        {pending.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No requests awaiting review.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {pending.map((request) => (
              <li key={request.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{request.user.fullName}</span>
                      <Badge tone="slate">{request.user.userType.toLowerCase()}</Badge>
                      {renewals.has(`${request.userId}:${request.plan}`) ? <Badge tone="blue">Renewal</Badge> : null}
                      {request.user.status !== "ACTIVE" ? <Badge tone="red">{request.user.status.toLowerCase()}</Badge> : null}
                    </div>
                    <p className="mt-1 break-all text-sm text-slate-600">{request.user.email}</p>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="font-semibold text-slate-900">{planLabels[request.plan]}</p>
                    <p className="mt-1 text-xs text-slate-500">Requested {formatDate(request.createdAt, true)}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Member&apos;s reference: <span className="font-medium text-slate-700">{request.requestedReference ?? "none provided"}</span>
                </p>
                <div className="mt-4 grid gap-4 rounded-lg bg-slate-50 p-4 xl:grid-cols-2">
                  <ActionForm action={reviewSubscription} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="subscriptionId" value={request.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="block min-w-0 text-xs font-medium text-slate-600">
                      Confirmed payment reference
                      <input name="paymentReference" required minLength={3} maxLength={100} defaultValue={request.requestedReference ?? ""} placeholder="External transaction ID" className={`${inputClass} mt-1`} />
                    </label>
                    <SubmitButton pendingLabel="Activating…">Confirm and activate</SubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewSubscription} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="subscriptionId" value={request.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <label className="block min-w-0 text-xs font-medium text-slate-600">
                      Rejection reason (shown to member)
                      <input name="note" maxLength={500} placeholder="e.g. Payment not received" className={`${inputClass} mt-1`} />
                    </label>
                    <ConfirmSubmitButton title="Reject this request?" message={`${request.user.fullName}'s request for ${planLabels[request.plan]} will be rejected. They can submit a new request later.`} confirmLabel="Reject request">
                      Reject
                    </ConfirmSubmitButton>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-8 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Recent administrative actions</h2>
          <div className="flex items-center gap-4">
            <Link href="/admin/unlocks" className="text-sm font-semibold text-brand hover:underline">Contact unlocks{pendingUnlocks ? ` (${pendingUnlocks})` : ""} →</Link>
            <Link href="/admin/verifications" className="text-sm font-semibold text-brand hover:underline">Verifications{openVerifications ? ` (${openVerifications})` : ""} →</Link>
            <Link href="/admin/account-reports" className="text-sm font-semibold text-brand hover:underline">Reports{openReports ? ` (${openReports})` : ""} →</Link>
            <Link href="/admin/accounts" className="text-sm font-semibold text-brand hover:underline">Manage accounts →</Link>
          </div>
        </div>
        {auditLog.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No administrative actions recorded yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {auditLog.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-3">
                <span><span className="font-semibold text-slate-900">{entry.admin.fullName}</span> · {actionLabels[entry.action] ?? entry.action} <span className="text-xs text-slate-400">({entry.targetType} {entry.targetId.slice(-6)})</span></span>
                <span className="text-xs text-slate-500">{formatDate(entry.createdAt, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
