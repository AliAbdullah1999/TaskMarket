import type { Metadata } from "next";
import Link from "next/link";
import { Pagination, pageParam } from "@/components/pagination";
import { Badge, EmptyState, PageHeader, buttonClass, inputClass, labelClass } from "@/components/ui";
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
    <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Administration" title="Verification requests" description="Each request is decided by a person. Approve only after you have done the check yourself: an uploaded document alone is not a verification." />
      <form className="mb-6 grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:grid-cols-[1fr_1fr_auto] sm:items-end">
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
        <button type="submit" className={buttonClass.secondary}>Filter</button>
      </form>
      {result.items.length ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface-muted text-xs uppercase tracking-wider text-slate-500">
              <tr><th scope="col" className="p-4">Member</th><th scope="col" className="p-4">Kind</th><th scope="col" className="p-4">Sent</th><th scope="col" className="p-4">Files</th><th scope="col" className="p-4">Status</th><th scope="col" className="p-4"><span className="sr-only">Open</span></th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.items.map((item) => (
                <tr key={item.id}>
                  <td className="p-4"><span className="block font-semibold text-slate-900">{item.businessName ?? item.user.fullName}</span><span className="text-xs text-slate-500">{item.user.email} · {item.user.userType === "EMPLOYER" ? "Employer" : "Worker"}{item.user.status !== "ACTIVE" ? ` · ${item.user.status.toLowerCase()}` : ""}</span></td>
                  <td className="p-4">{verificationKindLabels[item.kind].name}</td>
                  <td className="p-4 text-slate-600">{formatDate(item.createdAt, true)}</td>
                  <td className="p-4 tabular-nums text-slate-600">{item._count.documents}</td>
                  <td className="p-4"><Badge tone={verificationStatusMeta[item.status].tone}>{verificationStatusMeta[item.status].label}</Badge></td>
                  <td className="p-4 text-right"><Link href={`/admin/verifications/${item.id}`} className="font-semibold text-brand hover:underline">Review →</Link></td>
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
