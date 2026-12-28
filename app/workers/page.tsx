import type { Metadata } from "next";
import Link from "next/link";
import { CheckList, FeatureGrid, MarketingHero, MarketingSection, PHOTOS, PhotoFrame, PrimaryLink, SecondaryLink, cardClass, h2Class, sectionPad, type Feature } from "@/components/marketing";
import { Icon } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: "For workers",
  description: `Register your skills on ${APP_NAME} for free and let employers across Pakistan find and contact you.`,
};

const benefits: Feature[] = [
  { icon: "user", title: "Free, always", body: "Registering, being listed and being hired cost you nothing. We never charge workers." },
  { icon: "file", title: "One profile, no applications", body: "Describe your skills and experience once. There are no vacancies to search and no forms to fill in for each job." },
  { icon: "lock", title: "Your details stay hidden", body: "Employers see your skills, experience and city. Your name, mobile number, email and CV are shown only to an employer who chooses you." },
  { icon: "briefcase", title: "The work you want", body: "Say whether you want daily-wage or task work, or a salaried job. Employers looking for that kind of worker will find you." },
  { icon: "phone", title: "Employers call you", body: "An employer who chooses you contacts you directly on your mobile number or email. You decide whether to take the work." },
  { icon: "eye-off", title: "You stay in control", body: "Hide your profile from the search whenever you like, edit it at any time, or delete your account from your settings." },
];

export default function WorkersPage() {
  return (
    <main>
      <MarketingHero
        eyebrow="For workers"
        title="Let employers find you for what you can do."
        intro="Register once, describe your skills and experience, and employers looking for those skills can find you. It is free, and your contact details stay private until an employer chooses you."
        image={PHOTOS.electrician}
        note="Free for workers, always. You decide who you work for."
      >
        <PrimaryLink href="/signup/worker">Create a free worker profile</PrimaryLink>
        <SecondaryLink href="/how-it-works#workers">See the steps</SecondaryLink>
      </MarketingHero>

      <MarketingSection title="Why register">
        <FeatureGrid items={benefits} />
      </MarketingSection>

      <section className="bg-surface-sunken">
        <div className={`${sectionPad} grid items-center gap-10 lg:grid-cols-2 lg:gap-14`}>
          <div>
            <h2 className={h2Class}>A profile that gets found</h2>
            <p className="mt-3 text-[17px] leading-[1.6] text-slate-600">Employers search by skill, so the words on your profile are what bring them to you.</p>
            <div className="mt-8">
              <CheckList
                items={[
                  "Write your trade clearly, the way an employer would search for it",
                  "List every skill you can really do",
                  "Give your true years of experience and your city",
                  "Add a short summary of the work you have done",
                  "Keep your mobile number up to date: it is how you will be reached",
                ]}
              />
            </div>
          </div>
          <PhotoFrame photo={PHOTOS.electricianPanel} className="aspect-[16/11] rounded-3xl border border-line" />
        </div>
      </section>

      <MarketingSection title="Stay safe" intro="A few rules that protect you when an employer gets in touch.">
        <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="space-y-6">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
              <p className="inline-flex items-center gap-2.5 text-sm font-semibold text-amber-800"><Icon name="alert" className="h-5 w-5" />The one rule that matters most</p>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Never pay for a job</h3>
              <p className="mt-2 leading-[1.6] text-slate-700">
                {APP_NAME} is free for workers. No genuine employer will ask you for money for a job, an interview, a uniform, a registration or an introduction. If anyone does, do not pay, and <Link href="/contact" className="font-semibold text-brand underline">report it to us</Link>.
              </p>
            </div>
            <div className={`${cardClass} p-6 sm:p-8`}>
              <CheckList
                items={[
                  "Ask the employer who they are and what the work is before you agree to meet",
                  "Agree the wage, the hours and how you will be paid before you start",
                  "Do not write your phone number or email in your summary or skills. We hide them there",
                  "We do not check employers or the work they offer, so use your own judgement",
                ]}
              />
            </div>
          </div>
          <PhotoFrame photo={PHOTOS.phone} className="aspect-[4/3] rounded-3xl border border-line" sizes="(min-width: 1024px) 416px, 100vw" />
        </div>
        <p className="mt-12 border-t border-line pt-6 text-sm text-slate-600">
          More answers are in the <Link href="/faq#workers" className="font-semibold text-brand hover:underline">worker questions</Link>. How we handle your information is in the <Link href="/privacy" className="font-semibold text-brand hover:underline">Privacy Policy</Link>.
        </p>
      </MarketingSection>
    </main>
  );
}
