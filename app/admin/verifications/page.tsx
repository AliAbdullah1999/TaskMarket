import type { Metadata } from "next";
import Link from "next/link";
import { Pagination, pageParam } from "@/components/pagination";
import { Badge, Breadcrumb, EmptyState, Icon, PageHeader, buttonClass, filterBarClass, inputClass, labelClass, linkClass, tableClass, tableWrapClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { VERIFICATION_KINDS, VERIFICATION_STATUSES, listVerificationRequests, verificationKindLabels, verificationStatusMeta } from "@/lib/services/verification";

export const metadata: Metadata = { title: "Verifications" };

export default async function AdminVerificationsPage(props: PageProps<"/admin/verifications">) {
  const user = await requireUser(["ADMIN"]);
  const params = await props.searchParams;
  const status = typeof params.status === "string" ? params.status : "";
  const kind = typeof params.kind === "string" ? params.kind : "";
  const result = await listVerificationRequests(user, { status, kind, page: pageParam(params.page) });

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <Breadcrumb items={[{ label: "Admin console", href: "/admin" }, { label: "Verification requests" }]} />
      <PageHeader eyebrow="Trust and safety" title="Verification requests" description="Each request is decided by a person. Approve only after you have done the check yourself: an uploaded document alone is not a verification." />
      <form className={`${filterBarClass} grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end`}>
        <label className="block">
          <span className={labelClass}>Status</span>
          <select name="status" defaultValue={status} className={inputClass}>
            <option value="">Waiting or under review</option>
            {VERIFICATION_STATUSES.map((item) => <option key={item} value={item}>{verificationStatusMeta[item].label}</option>)}
            <option value="ALL">All requests</option>
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Kind</span>
          <select name="kind" defaultValue={kind} className={inputClass}>
            <option value="">All kinds</option>
            {VERIFICATION_KINDS.map((item) => <option key={item} value={item}>{verificationKindLabels[item].name}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" className={buttonClass.primary}>Filter</button>
          {status || kind ? <Link href="/admin/verifications" className={linkClass}>Clear</Link> : null}
        </div>
      </form>
      {result.items.length ? (
        <div className={tableWrapClass}>
          <table className={`${tableClass} !min-w-[760px]`}>
            <thead>
              <tr><th scope="col">Member</th><th scope="col">Kind</th><th scope="col">Sent</th><th scope="col">Files</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Open</span></th></tr>
            </thead>
            <tbody>
              {result.items.map((item) => (
                <tr key={item.id}>
                  <td><span className="block font-semibold text-slate-900">{item.businessName ?? item.user.fullName}</span><span className="text-[13px] text-slate-500">{item.user.email} · {item.user.userType === "EMPLOYER" ? "Employer" : "Worker"}{item.user.status !== "ACTIVE" ? ` · ${item.user.status.toLowerCase()}` : ""}</span></td>
                  <td className="font-medium text-slate-900">{verificationKindLabels[item.kind].name}</td>
                  <td className="whitespace-nowrap text-slate-600">{formatDate(item.createdAt, true)}</td>
                  <td className="tabular-nums text-slate-600">{item._count.documents}</td>
                  <td><Badge tone={verificationStatusMeta[item.status].tone}>{verificationStatusMeta[item.status].label}</Badge></td>
                  <td className="text-right"><Link href={`/admin/verifications/${item.id}`} className={`${buttonClass.secondary} !min-h-9 !px-3.5 text-[13px]`}>Review<Icon name="arrow-right" className="h-3.5 w-3.5" /></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="Nothing to review" description="No verification requests match this filter." />}
      <Pagination basePath="/admin/verifications" page={result.page} pageCount={result.pageCount} params={{ status, kind }} />
    </main>
  );
}
