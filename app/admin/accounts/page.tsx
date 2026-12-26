import type { Metadata } from "next";
import type { Prisma, UserType } from "@prisma/client";
import Link from "next/link";
import { setUserStatus } from "@/app/actions/admin";
import { ActionForm, ConfirmSubmitButton } from "@/components/action-form";
import { Pagination, pageParam, paginate } from "@/components/pagination";
import { Avatar, Badge, Breadcrumb, EmptyState, Icon, PageHeader, WithIcon, buttonClass, filterBarClass, inputClass, labelClass, linkClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, membershipStatusMeta, planLabels } from "@/lib/format";

export const metadata: Metadata = { title: "Accounts" };

const ROLES: { value: UserType; label: string }[] = [
  { value: "CANDIDATE", label: "Workers" },
  { value: "EMPLOYER", label: "Employers" },
  { value: "ADMIN", label: "Administrators" },
];
const PAGE = 20;

export default async function AdminAccountsPage(props: PageProps<"/admin/accounts">) {
  const admin = await requireUser(["ADMIN"]);
  const params = await props.searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const role = ROLES.find((item) => item.value === params.role)?.value ?? "";
  const status = params.status === "SUSPENDED" || params.status === "ACTIVE" ? params.status : "";
  const where: Prisma.UserWhereInput = {
    ...(role ? { userType: role } : {}),
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { fullName: { contains: q, mode: "insensitive" } }, { businessName: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const total = await prisma.user.count({ where });
  const { page, pageCount, skip, take } = paginate(total, pageParam(params.page), PAGE);
  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      city: true,
      userType: true,
      status: true,
      businessName: true,
      createdAt: true,
      candidateProfile: { select: { isPublic: true, headline: true } },
      subscriptions: { orderBy: { createdAt: "desc" }, take: 1, select: { plan: true, status: true, currentPeriodEnd: true } },
    },
  });

  const filtered = Boolean(q || role || status);
  const roleName: Partial<Record<UserType, string>> = { CANDIDATE: "Worker", EMPLOYER: "Employer", ADMIN: "Administrator" };

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Accounts" }]} />
      <PageHeader eyebrow="Operations" title="Accounts" description="Find a member, see their account details and suspend or reactivate them. A suspended member is signed out at once and cannot sign in; their data is kept." />
      <form role="search" className={`${filterBarClass} grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_190px_170px_auto] lg:items-end`}>
        <label className="block min-w-0 sm:col-span-2 lg:col-span-1">
          <span className={labelClass}>Member</span>
          <WithIcon icon="search"><input name="q" defaultValue={q} placeholder="Name, email or company" className={`${inputClass} pl-11`} /></WithIcon>
        </label>
        <label className="block">
          <span className={labelClass}>Role</span>
          <select name="role" defaultValue={role} className={inputClass}>
            <option value="">All roles</option>
            {ROLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Status</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">Any status</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" className={buttonClass.primary}>Filter</button>
          {filtered ? <Link href="/admin/accounts" className={linkClass}>Clear</Link> : null}
        </div>
      </form>
      <p className="mb-3 text-sm text-slate-600"><span className="font-semibold text-slate-900 tabular-nums">{total.toLocaleString()}</span> {total === 1 ? "account" : "accounts"}{filtered ? " match this filter" : ""}</p>
      {users.length === 0 ? (
        <EmptyState title="No accounts found" description="Try a different search or filter." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {users.map((user) => {
            const latest = user.subscriptions[0];
            const membership = latest ? membershipStatusMeta[latest.status === "ACTIVE" && latest.currentPeriodEnd && latest.currentPeriodEnd <= new Date() ? "EXPIRED" : latest.status] : null;
            const canManage = user.userType !== "ADMIN" && user.id !== admin.id;
            const suspended = user.status === "SUSPENDED";
            return (
              <li key={user.id} className={`grid gap-3 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start ${suspended ? "bg-rose-50/40" : ""}`}>
                <details className="group min-w-0">
                  <summary className="flex cursor-pointer list-none items-start gap-3 rounded-lg [&::-webkit-details-marker]:hidden">
                    <Avatar name={user.fullName} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                        {user.fullName}
                        <Badge tone={user.userType === "ADMIN" ? "blue" : "slate"}>{roleName[user.userType] ?? user.userType.toLowerCase()}</Badge>
                        {user.status !== "ACTIVE" ? <Badge tone="red">{suspended ? "Suspended" : user.status.toLowerCase()}</Badge> : null}
                        {latest && membership ? <Badge tone={membership.tone}>{planLabels[latest.plan]}: {membership.label}</Badge> : null}
                      </span>
                      <span className="mt-0.5 block break-all text-sm text-slate-600">{user.email}</span>
                      <span className="mt-1 inline-flex items-center gap-1 text-[13px] text-slate-500">Joined {formatDate(user.createdAt)} · <span className="inline-flex items-center gap-0.5 font-semibold text-brand">Details<Icon name="chevron-down" className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /></span></span>
                    </span>
                  </summary>
                  <dl className="mt-3 grid gap-x-6 gap-y-2 rounded-lg border border-line bg-brand-subtle p-4 text-[13px] text-slate-700 sm:ml-12 sm:grid-cols-2">
                    <div><dt className="text-slate-500">City</dt><dd className="font-medium text-slate-900">{user.city ?? "—"}</dd></div>
                    <div><dt className="text-slate-500">Phone</dt><dd className="font-medium text-slate-900">{user.phone ?? "—"}</dd></div>
                    {user.businessName ? <div><dt className="text-slate-500">Company</dt><dd className="font-medium text-slate-900">{user.businessName}</dd></div> : null}
                    {user.userType === "CANDIDATE" ? (
                      <div><dt className="text-slate-500">Profile</dt><dd className="font-medium text-slate-900">{user.candidateProfile?.isPublic ? "Shown to employers" : "Hidden"}{user.candidateProfile?.headline ? ` · ${user.candidateProfile.headline}` : ""}</dd></div>
                    ) : null}
                    {latest?.currentPeriodEnd ? <div><dt className="text-slate-500">Membership ends</dt><dd className="font-medium text-slate-900">{formatDate(latest.currentPeriodEnd)}</dd></div> : null}
                  </dl>
                </details>
                {canManage ? (
                  <ActionForm action={setUserStatus} className="sm:ml-12 md:ml-0">
                    <input type="hidden" name="userId" value={user.id} />
                    <input type="hidden" name="status" value={suspended ? "ACTIVE" : "SUSPENDED"} />
                    <ConfirmSubmitButton
                      title={suspended ? "Reactivate this account?" : "Suspend this account?"}
                      message={suspended ? `${user.fullName} will be able to sign in again.` : `${user.fullName} will be signed out and unable to sign in until reactivated. Their data is kept.`}
                      confirmLabel={suspended ? "Reactivate account" : "Suspend account"}
                      variant={suspended ? "primary" : "danger"}
                    >
                      {suspended ? "Reactivate" : "Suspend"}
                    </ConfirmSubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Pagination basePath="/admin/accounts" page={page} pageCount={pageCount} params={{ q, role, status }} />
    </main>
  );
}
