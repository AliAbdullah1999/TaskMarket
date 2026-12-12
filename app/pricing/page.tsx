import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cancelSubscriptionRequest, payOnline, requestSubscription } from "@/app/actions/subscriptions";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Badge, Card, Field, Icon, Notice, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { EMPLOYER_PLAN_ACCESS, EMPLOYER_PLAN_ORDER, type EmployerPlan, MEMBERSHIP_PERIOD, PLANS, RENEWAL_WINDOW_DAYS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getMembershipOverview, planRank } from "@/lib/entitlements";
import { formatDate, formatPKR, membershipStatusMeta, planLabels } from "@/lib/format";
import { safepayIsLive } from "@/lib/safepay";
import { onlinePaymentEnabled } from "@/lib/services/payments";
import { MAX_REPLACEMENTS } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Pricing" };

/** The plan most employers need: it is the first one that includes salaried workers. */
const RECOMMENDED: EmployerPlan = "EMPLOYER_GROWTH";
const EXAMPLE_FEES = EMPLOYER_PLAN_ACCESS[RECOMMENDED].fees;

const pricingQuestions = [
  { q: "Can I read a profile before I pay for it?", a: "Yes. With a plan you read every worker's skills, experience and summary in full. The service fee only opens the name, mobile number, email and CV of the worker you choose." },
  { q: "Does my plan renew by itself?", a: `No. A plan runs for one ${MEMBERSHIP_PERIOD} and then ends. No card is charged again. You can renew in the last ${RENEWAL_WINDOW_DAYS} days.` },
  { q: "How can I pay?", a: "By card where it is offered, or by bank transfer, JazzCash or Easypaisa. A transfer takes effect once our team has confirmed it." },
  { q: "What if a salaried hire does not work out?", a: `Each salaried hiring includes ${MAX_REPLACEMENTS} free replacements. You state the reason and unlock another salaried worker at no charge.` },
  { q: "Do workers pay anything?", a: "No. Workers register and are found free of charge, and we take no share of wages." },
];

function PricingQuestions() {
  return (
    <section className="mt-8 max-w-3xl">
      <h2 className="text-xl font-bold tracking-tight text-slate-950">Questions about pricing</h2>
      <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        {pricingQuestions.map((item) => (
          <details key={item.q} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-semibold text-slate-900 hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
              {item.q}
              <Icon name="chevron-down" className="h-5 w-5 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>
            <p className="px-5 pb-5 text-sm leading-6 text-slate-700">{item.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-4 text-sm text-slate-600">More answers are in the <Link href="/faq#employers" className="font-semibold text-brand hover:underline">FAQ</Link>.</p>
    </section>
  );
}

function PlanCard({ plan, current = false, children }: { plan: EmployerPlan; current?: boolean; children?: React.ReactNode }) {
  const details = PLANS[plan];
  const highlighted = current || plan === RECOMMENDED;
  return (
    <Card className={`flex flex-col p-6 sm:p-7 ${highlighted ? "border-brand ring-1 ring-brand" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">{details.audience}</p>
        {current ? <Badge tone="green">Your plan</Badge> : plan === RECOMMENDED ? <Badge tone="blue">Recommended</Badge> : null}
      </div>
      <h2 data-plan={plan} className="mt-3 text-2xl font-bold tracking-tight text-slate-950">{details.name}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">{details.description}</p>
      <p className="mt-5 text-3xl font-bold tracking-tight text-slate-950 tabular-nums">
        {formatPKR(details.price)}<span className="text-sm font-medium text-slate-500"> / {MEMBERSHIP_PERIOD}</span>
      </p>
      <ul className="mt-5 space-y-3 text-sm text-slate-700">
        {details.benefits.map((benefit) => (
          <li key={benefit} className="flex gap-2.5"><span aria-hidden="true" className="font-bold text-brand">✓</span><span>{benefit}</span></li>
        ))}
      </ul>
      {children ? <div className="mt-auto pt-6">{children}</div> : null}
    </Card>
  );
}

/** The service fee per worker, by the worker's category and the employer's plan. */
function ServiceFees() {
  return (
    <Card className="mt-8 p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-brand">Service fee at the time of hiring</p>
      <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-950">Pay only for the person you choose</h2>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
        Browsing technical profiles is included in your plan. A worker&apos;s name, phone number and email are shown after you pay the service fee for that worker. The fee depends on the worker&apos;s category.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="text-xs font-semibold text-slate-500">
            <tr>
              <th scope="col" className="py-2 pr-4">Worker category</th>
              {EMPLOYER_PLAN_ORDER.map((plan) => <th key={plan} scope="col" className="px-4 py-2 text-right">{PLANS[plan].name}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <th scope="row" className="py-3 pr-4 font-semibold text-slate-900">Daily-wage or task worker<span className="block text-xs font-normal text-slate-500">Per worker</span></th>
              {EMPLOYER_PLAN_ORDER.map((plan) => <td key={plan} className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.DAILY_WAGE)}</td>)}
            </tr>
            <tr>
              <th scope="row" className="py-3 pr-4 font-semibold text-slate-900">Salaried worker<span className="block text-xs font-normal text-slate-500">Per hiring, with {MAX_REPLACEMENTS} free replacements</span></th>
              {EMPLOYER_PLAN_ORDER.map((plan) => (
                <td key={plan} className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                  {EMPLOYER_PLAN_ACCESS[plan].workTypes.includes("SALARIED") ? formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.SALARIED) : <span className="font-normal text-slate-400">Not included</span>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-6 rounded-xl border border-line bg-surface-muted p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-slate-900">A worked example</h3>
        <p className="mt-1 text-sm leading-6 text-slate-600">One year on {PLANS[RECOMMENDED].name}, hiring one salaried worker and ten daily-wage workers:</p>
        <dl className="mt-3 max-w-md space-y-1.5 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-slate-600">{PLANS[RECOMMENDED].name} plan, one {MEMBERSHIP_PERIOD}</dt><dd className="tabular-nums text-slate-900">{formatPKR(PLANS[RECOMMENDED].price)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-600">1 salaried hiring</dt><dd className="tabular-nums text-slate-900">{formatPKR(EXAMPLE_FEES.SALARIED)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-600">10 daily-wage workers × {formatPKR(EXAMPLE_FEES.DAILY_WAGE)}</dt><dd className="tabular-nums text-slate-900">{formatPKR(10 * EXAMPLE_FEES.DAILY_WAGE)}</dd></div>
          <div className="flex justify-between gap-4 border-t border-slate-200 pt-1.5 font-semibold"><dt className="text-slate-900">Total for the year</dt><dd className="tabular-nums text-slate-950">{formatPKR(PLANS[RECOMMENDED].price + EXAMPLE_FEES.SALARIED + 10 * EXAMPLE_FEES.DAILY_WAGE)}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-slate-500">There are no other charges. Nothing renews by itself, and you are never charged twice for the same worker.</p>
      </div>
      <ul className="mt-5 space-y-1.5 text-xs leading-5 text-slate-500">
        <li>A salaried hiring that does not work out can be replaced with another salaried worker {MAX_REPLACEMENTS} times at no charge, with a reason each time. A further worker is a new hiring, with the fee again.</li>
        <li>Wages and the terms of work are agreed and paid directly between you and the worker. We take no part in them.</li>
      </ul>
    </Card>
  );
}

const paymentNotices: Record<string, { tone: "success" | "warning" | "info"; title: string; text: string }> = {
  success: { tone: "success", title: "Payment received", text: "Thank you. Your plan is active and a confirmation email is on its way." },
  pending: { tone: "warning", title: "We have not received your payment yet", text: "If you completed the payment, it can take a few minutes to reach us; your plan will start automatically and we will email you. If you did not finish paying, you can try again below. You are never charged twice for one attempt." },
  cancelled: { tone: "info", title: "Payment cancelled", text: "Nothing was charged. You can try again whenever you are ready." },
  unknown: { tone: "warning", title: "We could not find that payment", text: "Nothing was changed. If you paid and your plan is not active within a few minutes, contact support." },
};

export default async function PricingPage(props: PageProps<"/pricing">) {
  const { payment } = await props.searchParams;
  const paymentNotice = typeof payment === "string" ? paymentNotices[payment] : undefined;
  const payOnlineEnabled = onlinePaymentEnabled();
  const user = await getCurrentUser();
  // Workers use the platform free of charge and have nothing to buy.
  if (user?.userType === "CANDIDATE") redirect("/dashboard");
  const paymentInstructions = process.env.PAYMENT_INSTRUCTIONS?.trim();

  if (user?.userType !== "EMPLOYER") {
    return (
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
        <PageHeader eyebrow="Pricing" title="Simple pricing for employers" description="A yearly plan to search workers, and a service fee only when you choose someone. Workers never pay." />
        {user ? <Notice className="mb-6 max-w-2xl">Plans are available to employer accounts.</Notice> : null}
        <div className="grid gap-6 lg:grid-cols-3">
          {EMPLOYER_PLAN_ORDER.map((plan) => (
            <PlanCard key={plan} plan={plan}>
              {!user ? <Link href="/signup?role=EMPLOYER" className={`${plan === RECOMMENDED ? buttonClass.primary : buttonClass.secondary} w-full`}>Create an employer account</Link> : null}
            </PlanCard>
          ))}
        </div>
        <ServiceFees />
        <HowItWorks online={payOnlineEnabled} />
        <PricingQuestions />
      </main>
    );
  }

  const overview = await getMembershipOverview(prisma, user.id, EMPLOYER_PLAN_ORDER);
  const activePlan = overview.active?.plan ?? null;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader eyebrow="Pricing" title="Choose your plan" description="Every plan runs for one year. The plan decides which workers you can find; the service fee is paid only when you choose someone." />
      {paymentNotice ? <Notice tone={paymentNotice.tone} title={paymentNotice.title} className="mb-6 max-w-3xl">{paymentNotice.text}</Notice> : null}
      {overview.active ? (
        <Notice tone="success" title={`${PLANS[overview.active.plan].name} is active`} className="mb-6 max-w-3xl">
          Active until {formatDate(overview.active.currentPeriodEnd)}.
          {overview.upcoming ? ` Your renewal is approved and runs until ${formatDate(overview.upcoming.currentPeriodEnd)}.` : ""}
          {!overview.upcoming && !overview.pending && !overview.canRequest && overview.renewalOpensAt ? ` You can renew from ${formatDate(overview.renewalOpensAt)}, or move to a higher plan at any time.` : ""}
        </Notice>
      ) : null}
      {overview.pending ? (
        <div className="mb-6 max-w-3xl space-y-3">
          <Notice tone="warning" title={`${planLabels[overview.pending.plan]} request awaiting review`}>
            Submitted {formatDate(overview.pending.createdAt)}
            {overview.pending.requestedReference ? ` with payment reference ${overview.pending.requestedReference}` : ""}. Your current plan stays in effect until an administrator confirms your payment.
          </Notice>
          <ActionForm action={cancelSubscriptionRequest}>
            <input type="hidden" name="subscriptionId" value={overview.pending.id} />
            <ConfirmSubmitButton title="Cancel this request?" message="Your plan request will be withdrawn. You can submit a new one at any time." confirmLabel="Cancel request">
              Cancel request
            </ConfirmSubmitButton>
          </ActionForm>
        </div>
      ) : null}

      <div className="grid items-stretch gap-6 lg:grid-cols-3">
        {EMPLOYER_PLAN_ORDER.map((plan) => {
          const details = PLANS[plan];
          const isCurrent = activePlan === plan;
          const isUpgrade = activePlan !== null && planRank(plan) > planRank(activePlan);
          const verb = isCurrent ? "Renew" : isUpgrade ? "Upgrade to" : "Get";
          return (
            <PlanCard key={plan} plan={plan} current={isCurrent}>
              {overview.canStart(plan) ? (
                <div className="space-y-4">
                  {payOnlineEnabled ? (
                    <ActionForm action={payOnline}>
                      <input type="hidden" name="plan" value={plan} />
                      <SubmitButton className="w-full" pendingLabel="Opening secure payment…">{verb} {details.name}: pay {formatPKR(details.price)} by card</SubmitButton>
                    </ActionForm>
                  ) : null}
                  <details open={!payOnlineEnabled}>
                    <summary className={`cursor-pointer text-sm font-semibold text-brand ${payOnlineEnabled ? "" : "hidden"}`}>Pay by bank transfer, JazzCash or Easypaisa</summary>
                    <ActionForm action={requestSubscription} className={`space-y-3 ${payOnlineEnabled ? "mt-3" : ""}`} resetOnSuccess>
                      <input type="hidden" name="plan" value={plan} />
                      <Field label="Payment reference (optional)" hint="If you have already paid, enter the transaction ID.">
                        <input name="reference" maxLength={100} placeholder="e.g. TRX-12345678" className={inputClass} />
                      </Field>
                      <SubmitButton variant={payOnlineEnabled ? "secondary" : "primary"} className="w-full" pendingLabel="Submitting…">{verb === "Get" ? "Request" : verb} {details.name}</SubmitButton>
                    </ActionForm>
                  </details>
                  {isUpgrade ? <p className="text-xs leading-5 text-slate-500">An upgrade starts at once and runs a full year at the full price. Time left on your current plan is not refunded.</p> : null}
                </div>
              ) : isCurrent ? (
                <p className="text-sm text-slate-600">Active until {formatDate(overview.active?.currentPeriodEnd)}.</p>
              ) : overview.pending ? (
                <p className="text-sm text-slate-500">A plan request is waiting for review.</p>
              ) : (
                <p className="text-sm text-slate-500">Available when your current plan is due for renewal.</p>
              )}
            </PlanCard>
          );
        })}
      </div>
      {payOnlineEnabled ? (
        <p className="mt-4 max-w-3xl text-xs leading-5 text-slate-500">
          Card payments are made on the secure page of our payment provider, Safepay. We never see or store your card number.
          {safepayIsLive() ? "" : " Test mode: only Safepay test cards work and no money is taken."}
        </p>
      ) : null}
      {paymentInstructions ? <Notice title="How to pay by transfer" className="mt-6 max-w-3xl"><p className="whitespace-pre-line">{paymentInstructions}</p></Notice> : null}

      <ServiceFees />

      <Card className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-950">Plan history</h2>
          <Link href="/billing" className="text-sm font-semibold text-brand hover:underline">Billing and receipts →</Link>
        </div>
        {overview.history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No plan requests yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {overview.history.map((item) => {
              const lapsed = item.status === "ACTIVE" && item.currentPeriodEnd && item.currentPeriodEnd <= new Date();
              const meta = membershipStatusMeta[lapsed ? "EXPIRED" : item.status];
              return (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{planLabels[item.plan]}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Requested {formatDate(item.createdAt)}
                      {item.currentPeriodStart ? ` · ${formatDate(item.currentPeriodStart)} – ${formatDate(item.currentPeriodEnd)}` : ""}
                    </p>
                    {item.status === "REJECTED" && item.reviewNote ? <p className="mt-1 text-xs text-rose-700">Reason: {item.reviewNote}</p> : null}
                  </div>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <HowItWorks online={payOnlineEnabled} />
    </main>
  );
}

function HowItWorks({ online }: { online: boolean }) {
  return (
    <section className="mt-8 max-w-3xl rounded-xl border border-line bg-white p-5 text-sm leading-6 text-slate-600 shadow-card">
      <h2 className="font-semibold text-slate-900">How plans work</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {online ? (
          <li>Pay by card on our payment provider&apos;s secure page and your plan starts as soon as the payment is confirmed. Or pay by bank transfer, JazzCash or Easypaisa and an administrator activates the plan after confirming it.</li>
        ) : (
          <li>Request a plan, pay through the channel our team provides, and an administrator activates it after confirming the payment.</li>
        )}
        <li>A plan lasts one {MEMBERSHIP_PERIOD}. Nothing renews automatically; you can renew in the last {RENEWAL_WINDOW_DAYS} days.</li>
        <li>You can move to a higher plan at any time. It starts at once for a full year.</li>
        <li>The service fee is separate and is paid per worker, only when you unlock their contact details.</li>
      </ol>
    </section>
  );
}
