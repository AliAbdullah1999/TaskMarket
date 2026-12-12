import type { Metadata } from "next";
import Link from "next/link";
import { CheckList, FeatureGrid, MarketingHero, MarketingSection, PHOTOS, PhotoFrame, PrimaryLink, SecondaryLink, type Feature } from "@/components/marketing";
import { APP_NAME, LEGAL_ENTITY } from "@/lib/constants";

export const metadata: Metadata = {
  title: "About",
  description: `${APP_NAME} helps employers across Pakistan find workers by skill and hire them directly.`,
};

const principles: Feature[] = [
  { icon: "search", title: "Skill comes first", body: "Employers search by trade, skills, city and experience. A worker is found for what they can do, not for who they know." },
  { icon: "lock", title: "Private by default", body: "A worker's name, mobile number, email and CV stay hidden. Only the employer who chooses that worker gets to see them." },
  { icon: "user", title: "Free for workers", body: "Workers never pay to register, to be listed or to be hired. Nobody should pay for a job, and we say so plainly." },
  { icon: "phone", title: "Direct hiring", body: "The employer calls the worker and the two agree the work, wages and terms themselves. There is no agent in between." },
];

export default function AboutPage() {
  return (
    <main>
      <MarketingHero
        eyebrow={`About ${APP_NAME}`}
        title="Hiring by skill, with nobody in the middle."
        intro={`${APP_NAME} is a hiring tool for employers in Pakistan. Workers describe what they can do. Employers search those skills, choose a person and contact them directly.`}
        image={PHOTOS.electrician}
      >
        <PrimaryLink href="/signup?role=EMPLOYER">Start hiring</PrimaryLink>
        <SecondaryLink href="/how-it-works">See how it works</SecondaryLink>
      </MarketingHero>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-6">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-950">Why it works this way</h2>
            <div className="mt-5 space-y-4 leading-7 text-slate-700">
              <p>
                Finding a good electrician for a day, or a reliable accountant for years, usually depends on who you happen to know. Employers ask around. Workers wait to hear about work, or pay someone who promises to find it.
              </p>
              <p>
                {APP_NAME} turns that around. A worker registers once and describes their skills and experience. An employer searches for the skills they need and sees every matching profile, wherever the worker lives and whoever they know.
              </p>
              <p>
                It is not a job board. Employers do not post vacancies and workers do not send applications. The employer does the looking, so a worker is contacted only by someone who has already chosen them.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <PhotoFrame photo={PHOTOS.toolbelt} className="col-span-2 aspect-[16/9] rounded-2xl" />
            <PhotoFrame photo={PHOTOS.workbench} sizes="(min-width: 1024px) 270px, 50vw" />
            <PhotoFrame photo={PHOTOS.officeDesk} sizes="(min-width: 1024px) 270px, 50vw" />
          </div>
        </div>
      </section>

      <MarketingSection band title="What we stand for" intro="Four rules shape every part of the service.">
        <FeatureGrid items={principles} columns={2} />
      </MarketingSection>

      <MarketingSection title="What we are, and what we are not" intro="We would rather be clear about this before you sign up.">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-white p-6 shadow-card">
            <h3 className="text-lg font-semibold text-slate-950">What we do</h3>
            <div className="mt-4">
              <CheckList
                items={[
                  "Give workers one place to describe their skills and experience",
                  "Let employers search those profiles by skill, city and experience",
                  "Keep contact details hidden until an employer chooses a worker",
                  "Confirm each account's email address",
                ]}
              />
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-white p-6 shadow-card">
            <h3 className="text-lg font-semibold text-slate-950">What we do not do</h3>
            <ul className="mt-4 space-y-3 text-slate-700">
              {[
                "We are not an employer, a recruitment agency or a staffing agency",
                "We do not set, collect or pay wages. Those are agreed between the employer and the worker",
                "We do not verify a worker's identity, skills or background, or the work an employer offers",
                "We do not promise that a worker will be contacted or that an employer will find someone",
              ].map((item) => (
                <li key={item} className="flex gap-2.5"><span aria-hidden="true" className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-6 text-sm leading-6 text-slate-600">
          {LEGAL_ENTITY !== APP_NAME ? `${APP_NAME} is operated by ${LEGAL_ENTITY}. ` : ""}
          The full rules are in our <Link href="/terms" className="font-semibold text-brand hover:underline">Terms of Service</Link> and <Link href="/privacy" className="font-semibold text-brand hover:underline">Privacy Policy</Link>. Questions are welcome on the <Link href="/contact" className="font-semibold text-brand hover:underline">contact page</Link>.
        </p>
      </MarketingSection>
    </main>
  );
}
