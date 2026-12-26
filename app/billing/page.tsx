import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Icon, Notice, PageHeader, StatTile, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate, formatPKR, membershipStatusMeta, planLabels } from "@/lib/format";
import { getBillingOverview } from "@/lib/services/billing";
import { hireTypeLabels, listUnlocks } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Billing" };

const paymentStatusLabels: Record<string, string> = { PENDING: "Not completed", FAILED: "Not completed" };

export default async function BillingPage() {
  const user = await requireUser(["EMPLOYER"]);
  const now = new Date();
  const [billing, unlocks] = await Promise.all([getBillingOverview(user, now), listUnlocks(user)]);
  const paidUnlocks = unlocks.filter((unlock) => unlock.status === "UNLOCKED");
  if (!billing) notFound();
  const { plan, membership, entries, unfinished, totalPaid } = billing;
  const current = membership.active;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader
        eyebrow="Billing"
        title="Billing and receipts"
        description="Your plan periods, the service fees you paid to unlock contacts, and a receipt for every plan payment."
        action={<Link href="/pricing" className={buttonClass.primary}>{current ? "Manage membership" : `View ${plan.name}`}</Link>}
      />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile icon="plan" label="Current plan" value={current ? plan.name : plan.freeName} hint={current ? `Active until ${formatDate(current.currentPeriodEnd)}` : "No paid membership"} />
        <StatTile
          icon="clock"
          label="Next plan payment"
          value={membership.upcoming ? "Paid" : current ? formatPKR(plan.price) : "—"}
          hint={
            membership.upcoming
              ? `Next period starts ${formatDate(membership.upcoming.currentPeriodStart)}`
              : current
                ? `Renew by ${formatDate(current.currentPeriodEnd)} to keep your benefits. Nothing is charged automatically.`
                : "Nothing is charged automatically"
          }
        />
        <StatTile icon="card" label="Plan payments" value={formatPKR(totalPaid)} hint="Membership periods with a recorded amount" />
        <StatTile icon="wallet" label="Contact-unlock fees" value={formatPKR(paidUnlocks.reduce((sum, unlock) => sum + unlock.amount, 0))} hint={`${paidUnlocks.length.toLocaleString()} paid ${paidUnlocks.length === 1 ? "unlock" : "unlocks"}, counted separately from the plan`} />
      </div>

      {membership.pending ? (
        <Notice tone="warning" title={`Your ${planLabels[membership.pending.plan]} request from ${formatDate(membership.pending.createdAt)} is waiting for our team to confirm the payment`} className="mt-5">
          It appears below as a paid period, with a receipt, once it is confirmed.
        </Notice>
      ) : null}

      <section className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-950">Membership payments</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">Every plan request and payment on this account, newest first.</p>
        </div>
        {entries.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-600 sm:px-6">No payments yet. <Link href="/pricing" className="font-semibold text-brand hover:underline">See what {plan.name} includes</Link>.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-surface-muted text-[13px] font-semibold text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-3 sm:px-6">Date</th>
                  <th scope="col" className="px-4 py-3">Description</th>
                  <th scope="col" className="px-4 py-3">Paid by</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-5 py-3 sm:px-6">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((item) => {
                  const lapsed = item.status === "ACTIVE" && item.periodEnd !== null && item.periodEnd <= now;
                  const meta = membershipStatusMeta[lapsed ? "EXPIRED" : item.status];
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="whitespace-nowrap px-5 py-3 sm:px-6">{formatDate(item.paidAt ?? item.requestedAt)}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{planLabels[item.plan]}</p>
                        <p className="mt-0.5 text-[13px] text-slate-500">{item.periodStart ? `${formatDate(item.periodStart)} – ${formatDate(item.periodEnd)}` : "Not activated"}</p>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-slate-600">
                        {item.paidAt ? item.method : "—"}
                        {item.paidAt && item.reference ? <p className="mt-0.5 break-all text-slate-500">Ref: {item.reference}</p> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{!item.paidAt ? "—" : item.amount === null ? "Not recorded" : formatPKR(item.amount)}</td>
                      <td className="px-4 py-3"><Badge tone={meta.tone}>{item.paidAt && !lapsed && item.status === "ACTIVE" ? "Paid · active" : item.paidAt ? "Paid · ended" : meta.label}</Badge></td>
                      <td className="px-5 py-3 sm:px-6">
                        {item.receiptNumber ? (
                          <Link href={`/billing/receipts/${item.id}`} className="font-semibold text-brand hover:underline">{item.receiptNumber}</Link>
                        ) : (
                          <span className="text-[13px] text-slate-500">{item.paidAt ? "Ask support" : "—"}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-semibold text-slate-950">Service fees for unlocked contacts</h2>
            <p className="mt-0.5 text-[13px] text-slate-500">One fee per worker whose contact details you unlocked. Separate from your plan.</p>
          </div>
          <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Unlocked contacts<Icon name="arrow-right" /></Link>
        </div>
        {paidUnlocks.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-600 sm:px-6">You have not unlocked any contacts yet.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {paidUnlocks.map((unlock) => (
              <li key={unlock.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
                <span>
                  <span className="font-semibold text-slate-900">{unlock.contact?.fullName ?? "Worker"}</span>
                  <span className="text-slate-500"> · {hireTypeLabels[unlock.hireType].name} · {formatDate(unlock.unlockedAt ?? unlock.createdAt)}</span>
                  {unlock.paymentReference ? <span className="block break-all text-[13px] text-slate-500">Ref: {unlock.paymentReference}</span> : null}
                </span>
                <span className="font-semibold tabular-nums text-slate-900">{formatPKR(unlock.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {unfinished.length ? (
        <Card className="mt-5">
          <h2 className="text-base font-semibold text-slate-950">Card payments that were not completed</h2>
          <p className="mt-0.5 text-[13px] text-slate-500">You were not charged for these. A payment that completes later moves to the history above.</p>
          <ul className="mt-3 divide-y divide-line text-sm">
            {unfinished.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <span>{formatDate(payment.createdAt, true)} · {payment.plan ? planLabels[payment.plan] : "Contact unlock"} · {formatPKR(payment.amount)}</span>
                <Badge tone="slate">{paymentStatusLabels[payment.status] ?? payment.status}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </main>
  );
}
