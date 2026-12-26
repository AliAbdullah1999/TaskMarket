import type { Metadata } from "next";
import Link from "next/link";
import { reviewSubscription } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ActivityFeed, AttentionList, DailyColumns, DashboardSection, PipelineBars, type ActivityItem, type AttentionItem } from "@/components/dashboard";
import { Badge, Icon, PageHeader, StatTile, inputClass, workspaceMain, type IconName } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { expireLapsedMemberships } from "@/lib/entitlements";
import { formatDate, planLabels } from "@/lib/format";
import { hireTypeLabels } from "@/lib/services/unlocks";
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

const DAY = 86_400_000;
const TREND_DAYS = 30;

export default async function AdminPage() {
  await requireUser(["ADMIN"]);
  const now = new Date();
  await expireLapsedMemberships(prisma, now);
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (TREND_DAYS - 1) * DAY);

  const [openVerifications, openReports] = await Promise.all([countOpenVerifications(), countOpenAbuseReports()]);
  const [pending, candidateCount, employerCount, pendingUnlocks, unlockedContacts, activeMemberships, auditLog, byCity, byCategory, registrations, membershipsActivated, unlocksCompleted] = await Promise.all([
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
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { admin: { select: { fullName: true } } } }),
    prisma.user.groupBy({ by: ["city"], where: { userType: "CANDIDATE", city: { not: null } }, _count: { _all: true }, orderBy: { _count: { city: "desc" } }, take: 6 }),
    prisma.candidateProfile.groupBy({ by: ["workType"], _count: { _all: true } }),
    prisma.$queryRaw<{ day: Date; total: bigint }[]>`SELECT date_trunc('day', "createdAt") AS day, count(*) AS total FROM "User" WHERE "userType"::text IN ('CANDIDATE', 'EMPLOYER') AND "createdAt" >= ${since.toISOString()}::timestamp GROUP BY 1`,
    prisma.subscription.count({ where: { reviewedAt: { gte: since }, status: { in: ["ACTIVE", "EXPIRED"] } } }),
    prisma.contactUnlock.count({ where: { status: "UNLOCKED", unlockedAt: { gte: since } } }),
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

  const attention: AttentionItem[] = [
    { key: "plans", count: pending.length, label: "Membership requests to review", detail: "Confirm the payment, then activate or reject", href: "#membership-requests", tone: "urgent" },
    { key: "unlocks", count: pendingUnlocks, label: "Contact-unlock payments to confirm", detail: "Paid by bank transfer or mobile wallet", href: "/admin/unlocks", tone: "urgent" },
    { key: "verifications", count: openVerifications, label: "Verification requests", detail: "Documents waiting for a check", href: "/admin/verifications" },
    { key: "reports", count: openReports, label: "Open reports", detail: "Accounts reported by members", href: "/admin/account-reports" },
  ];

  const perDay = new Map(registrations.map((row) => [row.day.toISOString().slice(0, 10), Number(row.total)]));
  const days = Array.from({ length: TREND_DAYS }, (_, index) => {
    const date = new Date(since.getTime() + index * DAY);
    return { date, count: perDay.get(date.toISOString().slice(0, 10)) ?? 0 };
  });
  const registered = days.reduce((sum, day) => sum + day.count, 0);
  const cityCounts = Object.fromEntries(byCity.map((row) => [row.city ?? "", row._count._all]));
  const categoryCounts = Object.fromEntries(byCategory.map((row) => [row.workType, row._count._all]));

  const activity: ActivityItem[] = auditLog.map((entry) => ({
    key: entry.id,
    at: entry.createdAt,
    icon: /REJECTED|SUSPENDED|REMOVED|REVOKED/.test(entry.action) ? "alert" : /APPROVED|REACTIVATED|UPHELD/.test(entry.action) ? "check" : "file",
    tone: /REJECTED|SUSPENDED|REMOVED|REVOKED/.test(entry.action) ? "bad" : /APPROVED|REACTIVATED/.test(entry.action) ? "good" : "plain",
    title: actionLabels[entry.action] ?? entry.action,
    detail: `${entry.admin.fullName} · ${entry.targetType.toLowerCase()} …${entry.targetId.slice(-6)}`,
  }));

  const quickActions: [string, IconName, string][] = [
    ["/admin/memberships", "plan", "Review memberships"],
    ["/admin/unlocks", "phone", "Review contact payments"],
    ["/admin/accounts", "users", "Find accounts"],
    ["/admin/verifications", "shield", "Verification requests"],
    ["/admin/account-reports", "flag", "Reports"],
  ];

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader eyebrow="Admin console" title="Platform overview" description="What needs attention and what is happening across accounts. Approve plan requests and contact unlocks only after confirming payment in your external payment channel." />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile icon="user" label="Workers" value={candidateCount.toLocaleString()} hint="Worker accounts, all statuses" href="/admin/accounts?role=CANDIDATE" />
        <StatTile icon="building" label="Employers" value={employerCount.toLocaleString()} hint="Employer accounts, all statuses" href="/admin/accounts?role=EMPLOYER" />
        <StatTile icon="plan" label="Active memberships" value={activeMemberships.toLocaleString()} hint="Plans in their paid period today" href="/admin/memberships" />
        <StatTile icon="phone" label="Contacts unlocked" value={unlockedContacts.toLocaleString()} hint="Completed unlocks, all time" href="/admin/unlocks" />
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <AttentionList items={attention} emptyText="Nothing is waiting for review." />
        <DashboardSection title="Quick actions">
          <ul className="divide-y divide-line">
            {quickActions.map(([href, icon, label]) => (
              <li key={href}><Link href={href} className="flex items-center gap-3 px-5 py-3 text-sm font-medium text-slate-800 hover:bg-surface-muted sm:px-6"><Icon name={icon} className="text-slate-500" /><span className="flex-1">{label}</span><Icon name="arrow-right" className="text-slate-400" /></Link></li>
            ))}
          </ul>
        </DashboardSection>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <DashboardSection title="New accounts" description={`Workers and employers registered in the last ${TREND_DAYS} days, by day (UTC)`}>
          {registered ? <DailyColumns days={days} unit="accounts" /> : <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">No one has registered in the last {TREND_DAYS} days.</p>}
        </DashboardSection>
        <DashboardSection title="Payment activity" description={`Completed in the last ${TREND_DAYS} days. Memberships and contact unlocks are counted separately.`}>
          <dl className="grid grid-cols-2 divide-x divide-line">
            <div className="px-5 py-5 sm:px-6"><dt className="text-sm text-slate-600">Memberships activated</dt><dd className="mt-1 text-[28px] font-semibold leading-tight tabular-nums text-slate-950">{membershipsActivated.toLocaleString()}</dd></div>
            <div className="px-5 py-5 sm:px-6"><dt className="text-sm text-slate-600">Contacts unlocked</dt><dd className="mt-1 text-[28px] font-semibold leading-tight tabular-nums text-slate-950">{unlocksCompleted.toLocaleString()}</dd></div>
          </dl>
          <p className="border-t border-line px-5 py-3 text-[13px] leading-5 text-slate-500 sm:px-6">These are counts of confirmed payments, not revenue: refunds and accounting adjustments are not recorded here.</p>
        </DashboardSection>
        <DashboardSection title="Workers by city" description="The six cities with the most worker accounts">
          {byCity.length ? <PipelineBars counts={cityCounts} order={Object.keys(cityCounts)} labelFor={(city) => city} /> : <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">No worker has set a city yet.</p>}
        </DashboardSection>
        <DashboardSection title="Worker profiles by category" description="The kind of work each profile asks for">
          {byCategory.length ? <PipelineBars counts={categoryCounts} order={["DAILY_WAGE", "SALARIED"]} labelFor={(type) => hireTypeLabels[type as keyof typeof hireTypeLabels].worker} /> : <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">No worker profile exists yet.</p>}
        </DashboardSection>
      </div>

      <section id="membership-requests" className="mt-5 scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-950">Membership requests</h2>
          <div className="flex items-center gap-4">
            <Badge tone={pending.length ? "amber" : "slate"}>{pending.length} awaiting review</Badge>
            <Link href="/admin/memberships" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">History<Icon name="arrow-right" /></Link>
          </div>
        </div>
        {pending.length === 0 ? (
          <p className="flex items-center gap-2 px-5 py-5 text-sm text-slate-600 sm:px-6"><Icon name="check" className="text-brand" />No requests awaiting review.</p>
        ) : (
          <ul className="divide-y divide-line">
            {pending.map((request) => (
              <li key={request.id} className="px-5 py-5 sm:px-6">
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
                    <p className="mt-1 text-[13px] text-slate-500">Requested {formatDate(request.createdAt, true)}</p>
                  </div>
                </div>
                <p className="mt-2 text-[13px] text-slate-500">
                  Member&apos;s reference: <span className="font-medium text-slate-700">{request.requestedReference ?? "none provided"}</span>
                </p>
                <div className="mt-4 grid gap-4 rounded-lg border border-line bg-surface-muted p-4 xl:grid-cols-2">
                  <ActionForm action={reviewSubscription} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="subscriptionId" value={request.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="block min-w-0 text-[13px] font-medium text-slate-700">
                      Confirmed payment reference
                      <input name="paymentReference" required minLength={3} maxLength={100} defaultValue={request.requestedReference ?? ""} placeholder="External transaction ID" className={`${inputClass} mt-1`} />
                    </label>
                    <SubmitButton pendingLabel="Activating…">Confirm and activate</SubmitButton>
                  </ActionForm>
                  <ActionForm action={reviewSubscription} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input type="hidden" name="subscriptionId" value={request.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <label className="block min-w-0 text-[13px] font-medium text-slate-700">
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
      </section>

      <div className="mt-5">
        <DashboardSection title="Recent administrative actions" description="The latest entries of the audit log">
          <ActivityFeed items={activity} emptyText="No administrative actions recorded yet." />
        </DashboardSection>
      </div>
    </main>
  );
}
