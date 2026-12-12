import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHero, PHOTOS, PrimaryLink, SecondaryLink } from "@/components/marketing";
import { Icon } from "@/components/ui";
import { APP_NAME, EMPLOYER_PLAN_ACCESS, MEMBERSHIP_PERIOD, PLANS, RENEWAL_WINDOW_DAYS, UNLOCK_FEES } from "@/lib/constants";
import { formatPKR } from "@/lib/format";
import { MAX_REPLACEMENTS } from "@/lib/services/unlocks";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description: `Answers to common questions from employers and workers about ${APP_NAME}.`,
};

const link = "font-semibold text-brand hover:underline";

type Question = { q: string; a: React.ReactNode };

const groups: { id: string; title: string; questions: Question[] }[] = [
  {
    id: "general",
    title: "About the service",
    questions: [
      {
        q: `What is ${APP_NAME}?`,
        a: `A hiring tool for employers in Pakistan. Workers register a profile of their skills and experience. Employers search those profiles, choose a person and contact them directly.`,
      },
      {
        q: "Is it a job board?",
        a: "No. Employers do not post vacancies, and workers do not search or apply for jobs. The employer does the searching and contacts the worker they choose.",
      },
      {
        q: "Are you a recruitment agency?",
        a: "No. We provide the platform only. We are not an employer or an agency, and we take no part in the agreement between an employer and a worker.",
      },
      {
        q: "Do you verify workers or employers?",
        a: "We confirm each account's email address. We do not verify identities, skills, experience or background, or the work an employer offers. Please use your own judgement, as you would with any new contact.",
      },
      {
        q: "Can I have both a worker account and an employer account?",
        a: "Yes. One email address can hold one worker account and one employer account, and you can switch between them from the account menu.",
      },
    ],
  },
  {
    id: "employers",
    title: "For employers",
    questions: [
      {
        q: "What do I need to start searching?",
        a: <>An employer account with a confirmed email address and an active plan. The plans are on the <Link href="/pricing" className={link}>pricing page</Link>.</>,
      },
      {
        q: "What can I see before I pay for a worker?",
        a: "The worker's technical profile: trade, category of work, skills, years of experience, summary and city. Their name, mobile number, email address and CV are hidden until you unlock them.",
      },
      {
        q: "What does it cost to unlock a worker?",
        a: (
          <>
            A one-time service fee per worker, set by the worker&apos;s category: {formatPKR(UNLOCK_FEES.DAILY_WAGE)} for a daily-wage or task worker, and {formatPKR(UNLOCK_FEES.SALARIED)} per salaried hiring ({formatPKR(EMPLOYER_PLAN_ACCESS.EMPLOYER_BUSINESS.fees.SALARIED)} on the {PLANS.EMPLOYER_BUSINESS.name} plan). The exact amount is shown on the worker&apos;s profile before you pay. This is separate from your plan.
          </>
        ),
      },
      {
        q: "How long does a plan last, and does it renew by itself?",
        a: `Each plan runs for one ${MEMBERSHIP_PERIOD}. It does not renew automatically and no card is charged again. You can renew in the last ${RENEWAL_WINDOW_DAYS} days of the plan.`,
      },
      {
        q: "How can I pay?",
        a: "By card on our payment provider's secure page, where that is offered, or by bank transfer or mobile wallet. A card payment takes effect when the provider confirms it. A transfer takes effect once our team has confirmed your payment.",
      },
      {
        q: "What if a salaried hire does not work out?",
        a: `Each salaried hiring includes ${MAX_REPLACEMENTS} free replacements. State the reason and unlock another salaried worker at no charge. After ${MAX_REPLACEMENTS} replacements, a further worker is a new hiring and the service fee applies again. Replacements do not apply to daily-wage workers.`,
      },
      {
        q: "Do you take a share of the wages?",
        a: "No. Wages and terms are agreed and paid between you and the worker. We do not handle wages and take no commission on them.",
      },
      {
        q: "Do I keep a worker's details after my plan ends?",
        a: "Yes. Contact details you have unlocked stay on your contacts page. You need an active plan only to search and to unlock new workers.",
      },
      {
        q: "Can workers or other employers see my company?",
        a: "No. Employer details are not shown to workers or to other employers. A worker learns who you are when you contact them.",
      },
      {
        q: "Can I get a refund?",
        a: <>Once a plan has started or a worker&apos;s contact details have been shown, the payment is not refundable, except where the law requires otherwise. If a payment cannot be confirmed, the request is rejected and nothing is unlocked. The details are in the <Link href="/terms#fees" className={link}>Terms of Service</Link>.</>,
      },
    ],
  },
  {
    id: "workers",
    title: "For workers",
    questions: [
      {
        q: "Does it cost anything to register?",
        a: "No. Workers never pay: not to register, not to be listed and not to be hired. If anyone asks you to pay for a job, an interview or an introduction, do not pay, and report it to us.",
      },
      {
        q: "How do I find work here?",
        a: "You do not search or apply. You describe your skills once, and employers who need those skills find your profile. An employer who chooses you will call or email you directly.",
      },
      {
        q: "Who can see my name and phone number?",
        a: "Only an employer who has chosen you and paid the service fee for your contact details. Everyone else searching sees your skills, experience, summary, city and category, without your name, number, email or CV.",
      },
      {
        q: "Will I be told when an employer chooses me?",
        a: "We do not send a notification. The employer contacts you themselves, so keep your mobile number and email address up to date.",
      },
      {
        q: "Which category should I choose?",
        a: "Choose daily-wage or task work if you want to be hired by the day or by the job. Choose salaried if you want a regular job with a monthly salary. You can change it on your profile.",
      },
      {
        q: "Can I hide my profile?",
        a: "Yes. Turn off the search setting on your profile page and new employers will no longer find you. An employer who has already unlocked your details keeps them.",
      },
      {
        q: "Do I have to accept the work an employer offers?",
        a: "No. Whether you accept, and on what wage and terms, is your decision and is agreed between you and the employer.",
      },
      {
        q: "How do I delete my account?",
        a: <>From Account settings, at any time. What happens to your information is explained in the <Link href="/privacy" className={link}>Privacy Policy</Link>.</>,
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <main>
      <MarketingHero eyebrow="FAQ" title="Questions, answered." intro={`What employers and workers ask most often about ${APP_NAME}. If yours is not here, write to us.`} image={PHOTOS.workbench}>
        <PrimaryLink href="/contact">Contact us</PrimaryLink>
        <SecondaryLink href="/how-it-works">See how it works</SecondaryLink>
      </MarketingHero>

      <div className="mx-auto max-w-3xl px-5 py-14 sm:px-6">
        <nav aria-label="Question groups" className="flex flex-wrap gap-2 text-sm font-semibold">
          {groups.map((group) => (
            <a key={group.id} href={`#${group.id}`} className="rounded-full border border-line bg-white px-4 py-2 text-slate-700 hover:border-brand hover:text-brand">{group.title}</a>
          ))}
        </nav>

        {groups.map((group) => (
          <section key={group.id} id={group.id} className="mt-12 scroll-mt-24">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">{group.title}</h2>
            <div className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-card">
              {group.questions.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-slate-900 hover:bg-surface-muted sm:px-6 [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <Icon name="chevron-down" className="h-5 w-5 text-slate-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-5 pb-5 text-[15px] leading-7 text-slate-700 sm:px-6">{item.a}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
