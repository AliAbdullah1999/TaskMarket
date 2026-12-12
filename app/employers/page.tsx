import type { Metadata } from "next";
import Link from "next/link";
import { CheckList, FeatureGrid, MarketingHero, MarketingSection, PHOTOS, PhotoFrame, PhotoTiles, PrimaryLink, SecondaryLink, VisibilityCompare, type Feature } from "@/components/marketing";
import { Icon } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";
import { MAX_REPLACEMENTS } from "@/lib/services/unlocks";

export const metadata: Metadata = {
  title: "For employers",
  description: `Search workers across Pakistan by skill on ${APP_NAME}, unlock the contact details of the person you choose and hire them directly.`,
};

const benefits: Feature[] = [
  { icon: "search", title: "Search by what people can do", body: "Filter by trade, skills, city and years of experience, and sort by the profiles that match the most skills." },
  { icon: "users", title: "Daily-wage and salaried workers", body: "Find someone for a single task or a day's work, or a person for a permanent role. Each worker states which kind of work they want." },
  { icon: "wallet", title: "A fee only for the person you choose", body: "Browsing profiles costs nothing beyond your plan. The service fee applies when you unlock one worker's contact details, and you see it first." },
  { icon: "phone", title: "Hire directly", body: "You get the worker's own mobile number and email. Wages and terms are agreed between you, and no commission is taken on them." },
  { icon: "inbox", title: "Your contacts stay with you", body: "Every worker you unlock is kept on your contacts page, with their details and CV, even after your plan ends." },
  { icon: "trend", title: "Replacements for salaried hires", body: `If a salaried hire does not work out, replace them with another salaried worker up to ${MAX_REPLACEMENTS} times at no charge.` },
];

const promises = [
  { title: "Read before you pay", body: "Every profile is shown in full, skills and experience included, before you decide." },
  { title: "Pay only for your choice", body: "A service fee applies only to the worker whose contact details you unlock." },
  { title: "Never charged twice", body: "A worker you have unlocked stays unlocked. You cannot be charged for them again." },
  { title: "Nothing renews by itself", body: "Your plan ends after one year unless you choose to renew it." },
];

export default function EmployersPage() {
  return (
    <main>
      <MarketingHero
        eyebrow="For employers"
        title="Find skilled people without asking around."
        intro="Search worker profiles by skill, choose the person who fits and get their contact details. Then hire them yourself, on terms the two of you agree."
        image={PHOTOS.siteSupervisor}
      >
        <PrimaryLink href="/signup?role=EMPLOYER">Create an employer account</PrimaryLink>
        <SecondaryLink href="/pricing">See plans and fees</SecondaryLink>
      </MarketingHero>

      <MarketingSection eyebrow="For finding people yourself" title="What you get">
        <FeatureGrid items={benefits} />
      </MarketingSection>

      <MarketingSection band eyebrow="Who you can find" title="From a day's work to a permanent role" intro="Search any trade or role. These are a few of the kinds of work employers look for.">
        <PhotoTiles
          items={[
            { photo: PHOTOS.electricianPanel, label: "Electricians" },
            { photo: PHOTOS.welder, label: "Welders" },
            { photo: PHOTOS.mason, label: "Masons" },
            { photo: PHOTOS.cook, label: "Cooks" },
            { photo: PHOTOS.mechanic, label: "Mechanics" },
            { photo: PHOTOS.office, label: "Accountants" },
          ]}
        />
      </MarketingSection>

      <section aria-labelledby="promises-heading" className="mx-auto max-w-7xl px-5 py-16 sm:px-6">
        <div className="rounded-3xl bg-ink p-6 text-white sm:p-10">
          <h2 id="promises-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">Four things you can count on</h2>
          <ul className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            {promises.map((promise) => (
              <li key={promise.title}>
                <Icon name="check" className="h-5 w-5 text-emerald-400" />
                <p className="mt-2 font-semibold">{promise.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-300">{promise.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <MarketingSection band title="What you see, and when" intro="You judge a worker on their skills first. Their identity is shown once you have chosen them.">
        <VisibilityCompare />
      </MarketingSection>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-6">
        <div className="grid items-center gap-10 rounded-3xl border border-line bg-white p-6 shadow-card sm:p-10 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-950">Good to know before you start</h2>
            <div className="mt-5">
              <CheckList
                items={[
                  "You need a confirmed email address and an active plan to search and unlock",
                  "Pay by card where it is offered, or by bank transfer or mobile wallet",
                  "With a transfer, the plan or contact details open once our team confirms the payment",
                  "Your company details are not shown to workers or to other employers",
                  "We do not verify workers' skills or background, so check references as you normally would",
                ]}
              />
            </div>
            <p className="mt-6 text-sm text-slate-600">
              See each step on <Link href="/how-it-works#employers" className="font-semibold text-brand hover:underline">How it works</Link>, or read the <Link href="/faq#employers" className="font-semibold text-brand hover:underline">employer questions</Link>.
            </p>
          </div>
          <PhotoFrame photo={PHOTOS.team} />
        </div>
      </section>
    </main>
  );
}
