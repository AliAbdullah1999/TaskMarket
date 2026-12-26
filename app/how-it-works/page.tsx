import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHero, MarketingSection, PHOTOS, PhotoFrame, PrimaryLink, SecondaryLink, StepList, VisibilityCompare, type Step } from "@/components/marketing";
import { APP_NAME } from "@/lib/constants";
import { MAX_REPLACEMENTS } from "@/lib/services/unlocks";

export const metadata: Metadata = {
  title: "How it works",
  description: `How employers find and hire workers on ${APP_NAME}, and how workers are found.`,
};

const employerSteps: Step[] = [
  { title: "Create an employer account", body: "Sign up with your email address and confirm it with the 6-digit code we send you." },
  { title: "Choose a plan", body: "A plan opens the worker search for one year. Plans differ in which workers they cover: daily-wage and task workers, or salaried workers as well." },
  { title: "Search by skill", body: "Filter by trade, skills, city and years of experience. Every result is a technical profile: what the person can do, with no name or contact details." },
  { title: "Unlock the worker you choose", body: "Pay the service fee for that one worker to see their name, mobile number, email address and CV. The fee is shown on the profile before you pay." },
  { title: "Contact and hire them yourself", body: "Call or email the worker. The work, the wage and the terms are agreed between the two of you, outside the platform." },
  { title: "Replace a salaried hire if it does not work out", body: `Each salaried hiring comes with ${MAX_REPLACEMENTS} free replacements. Tell us the reason and unlock another salaried worker at no charge.` },
];

const workerSteps: Step[] = [
  { title: "Create a worker account", body: "Sign up with your email address and mobile number, and confirm your email with the code we send you. It is free." },
  { title: "Choose your category", body: "Pick the kind of work you want: daily-wage or task work, or a salaried job. You can change it later." },
  { title: "Describe your skills", body: "Add your trade, skills, years of experience and a short summary. You can also upload a CV. A fuller profile is found by more employers." },
  { title: "Wait for the call", body: "There is nothing to apply for. An employer who chooses you will call or email you directly, and you decide whether the work and the wage suit you." },
];

export default function HowItWorksPage() {
  return (
    <main>
      <MarketingHero
        eyebrow="How it works"
        title="From a need to a person you can call."
        intro={`${APP_NAME} is built around one idea: the employer does the searching. Here is each step, for employers and for workers.`}
        image={PHOTOS.siteTeam}
        note="Skills first. Contact details stay private until you choose."
      >
        <PrimaryLink href="/signup/employer">Find skilled workers</PrimaryLink>
        <SecondaryLink href="/signup/worker">Create a free worker profile</SecondaryLink>
      </MarketingHero>

      <MarketingSection id="employers" title="For employers" intro="Six steps, and you only pay a service fee for a worker you have chosen.">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <StepList steps={employerSteps} />
          <div className="hidden gap-6 lg:sticky lg:top-28 lg:grid">
            <PhotoFrame photo={PHOTOS.siteSupervisor} className="aspect-[4/5] rounded-3xl border border-line" sizes="416px" />
          </div>
        </div>
        <p className="mt-12 border-t border-line pt-6 text-sm text-slate-600">
          Plans and service fees are listed on the <Link href="/pricing" className="font-semibold text-brand hover:underline">pricing page</Link>. More detail for employers is on <Link href="/employers" className="font-semibold text-brand hover:underline">For employers</Link>.
        </p>
      </MarketingSection>

      <MarketingSection id="visibility" band title="What an employer can see" intro="A worker's identity is separate from their skills. The two are shown at different times.">
        <VisibilityCompare />
        <p className="mt-10 max-w-3xl leading-[1.6] text-slate-600">
          Contact details written into a headline, summary or skills are hidden automatically. A worker can also take their profile out of the search at any time from their profile page.
        </p>
      </MarketingSection>

      <MarketingSection id="workers" title="For workers" intro="Four steps, and nothing to pay at any point.">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <StepList steps={workerSteps} quiet />
          <PhotoFrame photo={PHOTOS.phone} className="aspect-[4/3] rounded-3xl border border-line" sizes="(min-width: 1024px) 416px, 100vw" />
        </div>
        <p className="mt-12 border-t border-line pt-6 text-sm text-slate-600">
          More detail for workers is on <Link href="/workers" className="font-semibold text-brand hover:underline">For workers</Link>. Common questions are answered in the <Link href="/faq" className="font-semibold text-brand hover:underline">FAQ</Link>.
        </p>
      </MarketingSection>
    </main>
  );
}
