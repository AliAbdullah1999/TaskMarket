import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cancelSubscriptionRequest, payOnline, requestSubscription } from "@/app/actions/subscriptions";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Accordion, cardClass, eyebrowClass, h2Class, h3Class } from "@/components/marketing";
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
    <section className="mt-14 lg:mt-20">
      <div className="mx-auto max-w-3xl">
        <h2 className={h2Class}>Questions about pricing</h2>
        <div className="mt-6"><Accordion items={pricingQuestions} /></div>
        <p className="mt-8 text-sm text-slate-600">More answers are in the <Link href="/faq#employers" className="font-semibold text-brand hover:underline">FAQ</Link>.</p>
      </div>
    </section>
  );
}

function PlanCard({ plan, current = false, children }: { plan: EmployerPlan; current?: boolean; children?: React.ReactNode }) {
  const details = PLANS[plan];
  const recommended = plan === RECOMMENDED;
  return (
    <div className={`relative flex flex-col rounded-2xl bg-surface p-6 shadow-card sm:p-7 ${recommended || current ? "border-2 border-brand" : "border border-line"}`}>
      <div className="flex min-h-7 items-start justify-between gap-3">
        <p className={eyebrowClass}>{details.audience}</p>
        {current ? (
          <Badge tone="green">Your plan</Badge>
        ) : recommended ? (
          <span className="rounded-md bg-brand-deep px-2 py-0.5 text-xs font-medium text-white">Recommended</span>
        ) : null}
      </div>
      <h2 data-plan={plan} className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{details.name}</h2>
      <p className="mt-1.5 min-h-12 text-[15px] leading-6 text-slate-600">{details.description}</p>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-line pt-5">
        <span className="whitespace-nowrap text-[32px] font-bold leading-none tracking-tight text-slate-950 tabular-nums">{formatPKR(details.price)}</span>
        <span className="text-[13px] font-medium text-slate-500">per {MEMBERSHIP_PERIOD}, membership only</span>
      </p>
      <dl className="mt-5 space-y-2 rounded-lg bg-surface-muted p-3.5 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-slate-600">Workers you can find</dt><dd className="text-right font-medium text-slate-900">{EMPLOYER_PLAN_ACCESS[plan].workTypes.includes("SALARIED") ? "Daily-wage and salaried" : "Daily-wage only"}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-600">Daily-wage unlock</dt><dd className="font-medium tabular-nums text-slate-900">{formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.DAILY_WAGE)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-slate-600">Salaried unlock</dt><dd className="font-medium tabular-nums text-slate-900">{EMPLOYER_PLAN_ACCESS[plan].workTypes.includes("SALARIED") ? formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.SALARIED) : "Not included"}</dd></div>
      </dl>
      <ul className="mt-5 space-y-3 text-[15px] leading-6 text-slate-700">
        {details.benefits.map((benefit) => (
          <li key={benefit} className="flex gap-3"><Icon name="check" className="mt-1 h-4 w-4 text-brand" /><span>{benefit}</span></li>
        ))}
      </ul>
      {children ? <div className="mt-auto pt-7">{children}</div> : null}
    </div>
  );
}

/** The service fee per worker, by the worker's category and the employer's plan. */
function ServiceFees() {
  const example = [
    [`${PLANS[RECOMMENDED].name} plan, one ${MEMBERSHIP_PERIOD}`, PLANS[RECOMMENDED].price],
    ["1 salaried hiring", EXAMPLE_FEES.SALARIED],
    [`10 daily-wage workers × ${formatPKR(EXAMPLE_FEES.DAILY_WAGE)}`, 10 * EXAMPLE_FEES.DAILY_WAGE],
  ] as const;
  return (
    <section className="mt-14 lg:mt-20">
      <p className={eyebrowClass}>Contact-unlock fee, separate from the membership</p>
      <h2 className={`mt-2 max-w-3xl ${h2Class}`}>Pay only for the person you choose</h2>
      <p className="mt-3 max-w-2xl text-[17px] leading-[1.6] text-slate-600">
        Browsing technical profiles is included in your plan. A worker&apos;s name, phone number and email are shown after you pay the service fee for that worker. The fee depends on the worker&apos;s category.
      </p>
      <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className={`${cardClass} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left">
              <thead>
                <tr className="border-b border-line text-sm font-semibold text-slate-500">
                  <th scope="col" className="px-7 py-5 sm:px-8">Worker category</th>
                  {EMPLOYER_PLAN_ORDER.map((plan) => <th key={plan} scope="col" className={`px-5 py-5 text-right ${plan === RECOMMENDED ? "bg-brand-soft/60 text-brand" : ""}`}>{PLANS[plan].name}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <tr>
                  <th scope="row" className="px-7 py-6 font-semibold text-slate-950 sm:px-8">Daily-wage or task worker<span className="mt-1 block text-sm font-normal text-slate-500">Per worker</span></th>
                  {EMPLOYER_PLAN_ORDER.map((plan) => <td key={plan} className={`px-5 py-6 text-right text-lg font-semibold tabular-nums text-slate-950 ${plan === RECOMMENDED ? "bg-brand-soft/60" : ""}`}>{formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.DAILY_WAGE)}</td>)}
                </tr>
                <tr>
                  <th scope="row" className="px-7 py-6 font-semibold text-slate-950 sm:px-8">Salaried worker<span className="mt-1 block text-sm font-normal text-slate-500">Per hiring, with {MAX_REPLACEMENTS} free replacements</span></th>
                  {EMPLOYER_PLAN_ORDER.map((plan) => (
                    <td key={plan} className={`px-5 py-6 text-right text-lg font-semibold tabular-nums text-slate-950 ${plan === RECOMMENDED ? "bg-brand-soft/60" : ""}`}>
                      {EMPLOYER_PLAN_ACCESS[plan].workTypes.includes("SALARIED") ? formatPKR(EMPLOYER_PLAN_ACCESS[plan].fees.SALARIED) : <span className="text-sm font-normal text-slate-500">Not included</span>}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 border-t border-line bg-surface-muted px-7 py-6 text-sm leading-6 text-slate-600 sm:px-8">
            <li>A salaried hiring that does not work out can be replaced with another salaried worker {MAX_REPLACEMENTS} times at no charge, with a reason each time. A further worker is a new hiring, with the fee again.</li>
            <li>Wages and the terms of work are agreed and paid directly between you and the worker. We take no part in them.</li>
          </ul>
        </div>
        <div className={`${cardClass} p-6 sm:p-7`}>
          <h3 className={h3Class}>A worked example</h3>
          <p className="mt-2 text-[15px] leading-6 text-slate-600">One year on {PLANS[RECOMMENDED].name}, hiring one salaried worker and ten daily-wage workers.</p>
          <dl className="mt-7 space-y-4 text-[15px]">
            {example.map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-4"><dt className="text-slate-600">{label}</dt><dd className="tabular-nums text-slate-950">{formatPKR(amount)}</dd></div>
            ))}
            <div className="flex items-baseline justify-between gap-4 border-t border-line pt-5">
              <dt className="font-semibold text-slate-950">Total for the year</dt>
              <dd className="text-2xl font-semibold tracking-tight tabular-nums text-brand">{formatPKR(PLANS[RECOMMENDED].price + EXAMPLE_FEES.SALARIED + 10 * EXAMPLE_FEES.DAILY_WAGE)}</dd>
            </div>
          </dl>
          <p className="mt-6 text-sm leading-6 text-slate-500">There are no other charges. Nothing renews by itself, and you are never charged twice for the same worker.</p>
        </div>
      </div>
    </section>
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
      <main className="mx-auto max-w-7xl px-5 pb-16 pt-12 sm:px-6 lg:pb-20 lg:pt-16">
        <header className="mx-auto max-w-3xl text-center">
          <p className={eyebrowClass}>Pricing</p>
          <h1 className="mt-3 text-[34px] font-semibold leading-[1.12] tracking-[-0.02em] text-slate-950 sm:text-[44px]">Simple pricing for employers</h1>
          <p className="mx-auto mt-5 max-w-xl text-[17px] leading-[1.6] text-slate-600">A yearly membership to search workers, and a separate contact-unlock fee only when you choose someone. Workers never pay.</p>
        </header>
        {user ? <Notice className="mx-auto mt-10 max-w-2xl">Plans are available to employer accounts.</Notice> : null}
        <div className="mt-10 grid items-stretch gap-5 lg:grid-cols-3">
          {EMPLOYER_PLAN_ORDER.map((plan) => (
            <PlanCard key={plan} plan={plan}>
              {!user ? <Link href="/signup/employer" className={`${plan === RECOMMENDED ? buttonClass.primary : buttonClass.secondary} w-full`}>Create an employer account</Link> : null}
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
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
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

      <div className="grid items-stretch gap-5 xl:grid-cols-3">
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
                  {isUpgrade ? <p className="text-[13px] leading-5 text-slate-500">An upgrade starts at once and runs a full year at the full price. Time left on your current plan is not refunded.</p> : null}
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
        <p className="mt-4 max-w-3xl text-[13px] leading-5 text-slate-500">
          Card payments are made on the secure page of our payment provider, Safepay. We never see or store your card number.
          {safepayIsLive() ? "" : " Test mode: only Safepay test cards work and no money is taken."}
        </p>
      ) : null}
      {paymentInstructions ? <Notice title="How to pay by transfer" className="mt-6 max-w-3xl"><p className="whitespace-pre-line">{paymentInstructions}</p></Notice> : null}

      <ServiceFees />

      <Card className="mt-14 lg:mt-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-950">Plan history</h2>
          <Link href="/billing" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Billing and receipts<Icon name="arrow-right" /></Link>
        </div>
        {overview.history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No plan requests yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {overview.history.map((item) => {
              const lapsed = item.status === "ACTIVE" && item.currentPeriodEnd && item.currentPeriodEnd <= new Date();
              const meta = membershipStatusMeta[lapsed ? "EXPIRED" : item.status];
              return (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{planLabels[item.plan]}</p>
                    <p className="mt-0.5 text-[13px] text-slate-500">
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
  const points = [
    {
      title: "Starting a plan",
      body: online
        ? "Pay by card on our payment provider's secure page and your plan starts as soon as the payment is confirmed. Or pay by bank transfer, JazzCash or Easypaisa and an administrator activates the plan after confirming it."
        : "Request a plan, pay through the channel our team provides, and an administrator activates it after confirming the payment.",
    },
    { title: `One ${MEMBERSHIP_PERIOD}, no auto-renewal`, body: `A plan lasts one ${MEMBERSHIP_PERIOD}. Nothing renews automatically; you can renew in the last ${RENEWAL_WINDOW_DAYS} days.` },
    { title: "Upgrade when you need to", body: "You can move to a higher plan at any time. It starts at once for a full year." },
    { title: "The service fee is separate", body: "It is paid per worker, only when you unlock their contact details." },
  ];
  return (
    <section className="mt-14 lg:mt-20">
      <h2 className={h2Class}>How plans work</h2>
      <ol className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {points.map((point, index) => (
          <li key={point.title} className="border-t border-slate-300 pt-5">
            <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-deep text-[13px] font-semibold tabular-nums text-white">{index + 1}</span>
            <h3 className="mt-3 text-base font-semibold tracking-tight text-slate-950">{point.title}</h3>
            <p className="mt-2 text-[15px] leading-[1.6] text-slate-600">{point.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
