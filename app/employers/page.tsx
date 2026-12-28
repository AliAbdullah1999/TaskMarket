import type { Metadata } from "next";
import Link from "next/link";
import { CheckList, FeatureGrid, MarketingHero, MarketingSection, PHOTOS, PhotoFrame, PhotoTiles, PrimaryLink, SecondaryLink, VisibilityCompare, DarkBand, h2Class, sectionPad, type Feature } from "@/components/marketing";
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
        note="Read every profile in full before you pay for anyone."
      >
        <PrimaryLink href="/signup/employer">Create an employer account</PrimaryLink>
        <SecondaryLink href="/pricing">See plans and fees</SecondaryLink>
      </MarketingHero>

      <MarketingSection eyebrow="For finding people yourself" title="What you get">
        <FeatureGrid items={benefits} />
      </MarketingSection>

      <MarketingSection band eyebrow="Who you can find" title="From a day's work to a permanent role" intro="Search any trade or role. These are a few of the kinds of work employers look for.">
        <PhotoTiles
          items={[
            { photo: PHOTOS.electrician, label: "Electricians" },
            { photo: PHOTOS.welder, label: "Welders" },
            { photo: PHOTOS.mason, label: "Masons" },
            { photo: PHOTOS.cook, label: "Cooks" },
            { photo: PHOTOS.tailor, label: "Tailors" },
            { photo: PHOTOS.office, label: "Accountants" },
          ]}
        />
      </MarketingSection>

      <DarkBand id="promises-heading" title="Four things you can count on" items={promises} />

      <MarketingSection title="What you see, and when" intro="You judge a worker on their skills first. Their identity is shown once you have chosen them.">
        <VisibilityCompare />
      </MarketingSection>

      <section className="bg-surface-sunken">
        <div className={`${sectionPad} grid items-center gap-10 lg:grid-cols-2 lg:gap-14`}>
          <div>
            <h2 className={h2Class}>Good to know before you start</h2>
            <div className="mt-8">
              <CheckList
                items={[
                  "You need a confirmed email address and an active plan to search and unlock",
                  "Pay by card where it is offered, or by bank transfer or mobile wallet",
                  "With a transfer, the plan or contact details open once our team confirms the payment",
                  "Your company details are not shown to workers or to other employers",
                  "A profile shows any checks our team has done; none is a guarantee, so check references as you normally would",
                ]}
              />
            </div>
            <p className="mt-10 text-sm text-slate-600">
              See each step on <Link href="/how-it-works#employers" className="font-semibold text-brand hover:underline">How it works</Link>, or read the <Link href="/faq#employers" className="font-semibold text-brand hover:underline">employer questions</Link>.
            </p>
          </div>
          <PhotoFrame photo={PHOTOS.siteTeam} className="aspect-[4/3] rounded-3xl border border-line" />
        </div>
      </section>
    </main>
  );
}
