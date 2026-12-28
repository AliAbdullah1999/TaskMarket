import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { APP_NAME, LEGAL_ENTITY, SUPPORT_EMAIL } from "@/lib/constants";
import { formatDate, formatPKR } from "@/lib/format";
import { getReceipt } from "@/lib/services/billing";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

export default async function ReceiptPage(props: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["CANDIDATE", "EMPLOYER", "ADMIN"]);
  const { id } = await props.params;
  const receipt = await getReceipt(user, id);
  // Someone else's receipt and a receipt that does not exist look the same.
  if (!receipt) notFound();

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-6 sm:py-10 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={user.userType === "ADMIN" ? "/admin/memberships" : "/billing"} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">
          ← {user.userType === "ADMIN" ? "Membership history" : "Billing"}
        </Link>
        <PrintButton className={buttonClass.secondary}>Print or save as PDF</PrintButton>
      </div>
      <article data-receipt={receipt.number} className="rounded-xl border border-line bg-surface shadow-card p-6 shadow-xs sm:p-10 print:rounded-none print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <div>
            <Logo mark={false} />
            {LEGAL_ENTITY !== APP_NAME ? <p className="mt-1 text-sm text-slate-600">{LEGAL_ENTITY}</p> : null}
            {SUPPORT_EMAIL ? <p className="mt-1 text-sm text-slate-600">{SUPPORT_EMAIL}</p> : null}
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Receipt</h1>
            <p className="mt-1 text-sm font-semibold text-slate-800">{receipt.number}</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-[13px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">Paid {formatDate(receipt.paidAt)}</p>
          </div>
        </header>

        <dl className="grid gap-6 border-b border-line py-6 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-slate-500">Billed to</dt>
            <dd className="mt-2 leading-6 text-slate-800">
              <span className="block font-semibold text-slate-950">{receipt.billedTo.name}</span>
              {receipt.billedTo.contact !== receipt.billedTo.name ? <span className="block">{receipt.billedTo.contact}</span> : null}
              <span className="block break-all">{receipt.billedTo.email}</span>
              {receipt.billedTo.city ? <span className="block">{receipt.billedTo.city}, Pakistan</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">Payment</dt>
            <dd className="mt-2 leading-6 text-slate-800">
              <span className="block">{receipt.method}</span>
              {receipt.reference ? <span className="block break-all">Reference: {receipt.reference}</span> : null}
            </dd>
          </div>
        </dl>

        <table className="mt-6 w-full text-left text-sm">
          <thead className="text-xs font-semibold text-slate-500">
            <tr>
              <th scope="col" className="pb-3">Description</th>
              <th scope="col" className="pb-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line align-top">
              <td className="py-4">
                <p className="font-semibold text-slate-950">{receipt.planName} membership</p>
                <p className="mt-1 text-slate-600">{formatDate(receipt.periodStart)} to {formatDate(receipt.periodEnd)}</p>
              </td>
              <td className="py-4 text-right tabular-nums text-slate-900">{formatPKR(receipt.amount)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="border-t border-line">
              <th scope="row" className="rounded-l-lg bg-brand-soft px-4 py-3.5 text-left text-base font-semibold text-slate-950">Total paid</th>
              <td className="rounded-r-lg bg-brand-soft px-4 py-3.5 text-right text-lg font-bold tabular-nums text-slate-950">{formatPKR(receipt.amount)}</td>
            </tr>
          </tfoot>
        </table>

        <p className="mt-8 text-[13px] leading-5 text-slate-500">
          This receipt confirms payment for the membership period shown. It is not a tax invoice.
          {SUPPORT_EMAIL ? ` Questions about this payment: ${SUPPORT_EMAIL}.` : ""}
        </p>
      </article>
    </main>
  );
}
