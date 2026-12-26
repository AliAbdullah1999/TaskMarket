import type { Metadata } from "next";
import type { Prisma, SubscriptionStatus } from "@prisma/client";
import Link from "next/link";
import { Pagination, pageParam, paginate } from "@/components/pagination";
import { Badge, Breadcrumb, EmptyState, Icon, PageHeader, WithIcon, buttonClass, filterBarClass, inputClass, labelClass, linkClass, tableClass, tableWrapClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { expireLapsedMemberships } from "@/lib/entitlements";
import { formatDate, formatPKR, membershipStatusMeta, planLabels } from "@/lib/format";

export const metadata: Metadata = { title: "Membership history" };

const STATUSES: SubscriptionStatus[] = ["REQUESTED", "ACTIVE", "EXPIRED", "REJECTED", "CANCELLED"];
const PAGE = 25;

export default async function AdminMembershipsPage(props: PageProps<"/admin/memberships">) {
  await requireUser(["ADMIN"]);
  await expireLapsedMemberships(prisma);
  const params = await props.searchParams;
  const status = STATUSES.find((value) => value === params.status) ?? "";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const where: Prisma.SubscriptionWhereInput = {
    ...(status ? { status } : {}),
    ...(q ? { user: { OR: [{ email: { contains: q, mode: "insensitive" } }, { fullName: { contains: q, mode: "insensitive" } }] } } : {}),
  };
  const total = await prisma.subscription.count({ where });
  const { page, pageCount, skip, take } = paginate(total, pageParam(params.page), PAGE);
  const rows = await prisma.subscription.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    include: { user: { select: { fullName: true, email: true } }, reviewedBy: { select: { fullName: true } } },
  });

  const filtered = Boolean(status || q);

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Membership history" }]} />
      <PageHeader
        eyebrow="Operations"
        title="Membership history"
        description="Every membership request and its outcome: who asked, which plan, the payment references and who reviewed it."
        action={<Link href="/admin#membership-requests" className={buttonClass.secondary}>Review waiting requests</Link>}
      />
      <form role="search" className={`${filterBarClass} grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_auto] sm:items-end`}>
        <label className="block min-w-0">
          <span className={labelClass}>Member</span>
          <WithIcon icon="search"><input name="q" defaultValue={q} placeholder="Name or email" className={`${inputClass} pl-11`} /></WithIcon>
        </label>
        <label className="block">
          <span className={labelClass}>Status</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">All statuses</option>
            {STATUSES.map((value) => <option key={value} value={value}>{membershipStatusMeta[value].label}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" className={buttonClass.primary}>Filter</button>
          {filtered ? <Link href="/admin/memberships" className={linkClass}>Clear</Link> : null}
        </div>
      </form>
      <p className="mb-3 text-sm text-slate-600"><span className="font-semibold text-slate-900 tabular-nums">{total.toLocaleString()}</span> {total === 1 ? "record" : "records"}{filtered ? " match this filter" : ""}</p>
      {rows.length === 0 ? (
        <EmptyState title="No membership records" description={filtered ? "Nothing matches this filter. Clear it to see every record." : "Membership requests appear here once an employer asks for a plan."} />
      ) : (
        <div className={tableWrapClass}>
          <table className={`${tableClass} !min-w-[940px]`}>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Plan</th>
                <th scope="col">Status</th>
                <th scope="col">Requested</th>
                <th scope="col">Period</th>
                <th scope="col">Payment</th>
                <th scope="col">Reviewed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const meta = membershipStatusMeta[row.status];
                return (
                  <tr key={row.id}>
                    <td><p className="font-semibold text-slate-900">{row.user.fullName}</p><p className="break-all text-[13px] text-slate-500">{row.user.email}</p></td>
                    <td className="font-medium text-slate-900">{planLabels[row.plan]}</td>
                    <td><Badge tone={meta.tone}>{meta.label}</Badge></td>
                    <td className="whitespace-nowrap text-slate-600">{formatDate(row.createdAt)}</td>
                    <td className="whitespace-nowrap text-slate-600">{row.currentPeriodStart ? `${formatDate(row.currentPeriodStart)} – ${formatDate(row.currentPeriodEnd)}` : "—"}</td>
                    <td className="text-[13px] leading-5 text-slate-600">
                      {row.amount !== null ? <p className="text-sm font-semibold text-slate-900 tabular-nums">{formatPKR(row.amount)}</p> : null}
                      <p>Member&apos;s reference: {row.requestedReference ?? "—"}</p>
                      <p>Confirmed reference: {row.paymentReference ?? "—"}</p>
                      {row.amount !== null && row.currentPeriodStart ? <Link href={`/billing/receipts/${row.id}`} className="mt-1 inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Icon name="file" className="h-3.5 w-3.5" />Receipt</Link> : null}
                    </td>
                    <td className="text-[13px] leading-5 text-slate-600">
                      {row.reviewedAt ? <p>{formatDate(row.reviewedAt)} by {row.reviewedBy?.fullName ?? "—"}</p> : "—"}
                      {row.reviewNote ? <p className="mt-1 text-slate-500">{row.reviewNote}</p> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/admin/memberships" page={page} pageCount={pageCount} params={{ q, status }} />
    </main>
  );
}
