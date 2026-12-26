import Link from "next/link";
import { redirect } from "next/navigation";
import { Accordion, ArrowLink, MarketingSection, PHOTOS, PhotoFrame, PhotoTiles, VisibilityCompare, cardClass, eyebrowClass, h2Class, sectionPad } from "@/components/marketing";
import { Icon, buttonClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { APP_NAME, CITIES, TRADE_EXAMPLES } from "@/lib/constants";

// The home page says what the service does. Plans and fees are deliberately left to /pricing.
const steps = [
  { icon: "user", title: "Create an account", body: "Workers join free. Employers choose a yearly plan." },
  { icon: "search", title: "Search, or be found", body: "Employers filter profiles by trade, skills, city and experience." },
  { icon: "lock", title: "Unlock a contact", body: "A service fee applies only for the worker you choose." },
  { icon: "phone", title: "Connect directly", body: "Call or message. Wages and terms are agreed between you." },
] as const;

const employerPoints = [
  { icon: "search", title: "Search, don't advertise", body: "There is no vacancy to write and no pile of applications to read. You look for the skill and open the profiles that fit." },
  { icon: "eye", title: "Judge the work first", body: "Every profile shows trade, skills, experience and a summary of past work before you pay anything for a contact." },
  { icon: "wallet", title: "Pay for the contact you want", body: "A yearly plan opens the search. A service fee applies only when you unlock one worker's contact details." },
] as const;

const workerPoints = [
  "Create your profile once and describe your skills and experience",
  "Free: workers never pay anything",
  "Your name and contact details stay private until an employer unlocks them",
  "Hide your profile whenever you are not looking for work",
];

const categories = [
  { photo: PHOTOS.electrician, label: "Electricians" },
  { photo: PHOTOS.welder, label: "Welders and fabricators" },
  { photo: PHOTOS.mechanic, label: "Mechanics" },
  { photo: PHOTOS.mason, label: "Masons and builders" },
  { photo: PHOTOS.cook, label: "Cooks" },
  { photo: PHOTOS.office, label: "Office and accounts" },
] as const;

const questions = [
  { q: "Is this a job board?", a: "No. Employers do not post vacancies and workers do not apply. The employer searches worker profiles and contacts the person they choose." },
  { q: "What can an employer see about a worker?", a: "The technical profile: trade, skills, years of experience, a short summary and city. The worker's name, mobile number, email and CV stay hidden until the employer unlocks that worker." },
  { q: "Who agrees the wage?", a: "The employer and the worker, directly. We take no part in wages or terms, and no share of them." },
  { q: "Do you check workers?", a: "We confirm each account's email address. A worker may also ask our team to review their documents, and the profile then shows exactly which checks were done. Most profiles carry none, and a check is not a guarantee of anyone's work, so ask for references as you normally would." },
];

const cities = CITIES.filter((city) => city !== "Remote");

/** A small drawing of a search result, laid over the hero photograph. It shows no real person. */
function ProfilePreview() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-line bg-surface p-4 shadow-raised">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">Worker W-7K2M9Q</p>
          <p className="mt-0.5 text-[15px] font-semibold text-slate-950">House and industrial electrician</p>
        </div>
        <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">Daily-wage</span>
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-600">
        <span className="inline-flex items-center gap-1"><Icon name="pin" className="h-3.5 w-3.5 text-slate-400" />Lahore</span>
        <span className="inline-flex items-center gap-1"><Icon name="briefcase" className="h-3.5 w-3.5 text-slate-400" />8 years of experience</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {["Wiring", "Distribution boards", "Solar"].map((skill) => <span key={skill} className="rounded-md bg-surface-sunken px-2 py-1 text-xs font-medium text-slate-700">{skill}</span>)}
      </div>
      <p className="mt-3 flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-xs font-medium text-brand-ink"><Icon name="lock" className="h-3.5 w-3.5 text-brand" />Name, phone, email and CV private until unlocked</p>
      <p className="mt-2 text-[11px] text-slate-500">Example of a profile in search. Not a real person.</p>
    </div>
  );
}

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main>
      <section className="relative overflow-hidden border-b border-brand-soft-strong bg-linear-to-br from-surface via-brand-subtle to-brand-soft-strong">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10 lg:py-16">
          <div>
            <p className={eyebrowClass}>Skills first. Connect directly.</p>
            <h1 className="mt-3 max-w-xl text-[36px] font-bold leading-[1.08] tracking-[-0.025em] text-slate-950 sm:text-[46px] lg:text-[3.4rem]">
              Find skilled people.<br />Connect directly.
            </h1>
            <p className="mt-5 max-w-lg text-[17px] leading-[1.6] text-slate-700">
              Discover workers and professionals across Pakistan. Review their skills and experience before unlocking their contact details.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup/employer" className={`${buttonClass.primary} !min-h-12 !px-6 text-[15px]`}>Find skilled workers<Icon name="arrow-right" /></Link>
              <Link href="/signup/worker" className={`${buttonClass.secondary} !min-h-12 !px-6 text-[15px]`}>Create a free profile</Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
              <li className="flex items-center gap-2"><Icon name="lock" className="text-brand" />Contact details stay private until unlocked</li>
              <li className="flex items-center gap-2"><Icon name="check" className="text-brand" />Free for workers, always</li>
            </ul>
          </div>
          <div className="relative pb-10 sm:pb-0">
            <PhotoFrame photo={PHOTOS.electrician} className="aspect-[4/3] rounded-3xl shadow-raised lg:aspect-[5/4] lg:[clip-path:polygon(14%_0,100%_0,100%_100%,0_100%)]" sizes="(min-width: 1024px) 620px, 100vw" />
            <div className="absolute -bottom-2 left-3 w-[min(19rem,calc(100%-1.5rem))] sm:bottom-6 sm:left-6 lg:-left-4"><ProfilePreview /></div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-6 lg:pt-12">
          <div className="rounded-3xl border border-brand-soft-strong bg-brand-subtle px-5 py-8 shadow-card sm:px-8">
            <h2 className={`text-center ${h2Class}`}>How {APP_NAME} works</h2>
            <ol className="mt-8 grid gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, index) => (
                <li key={step.title} className="relative px-4 text-center">
                  {index ? <Icon name="arrow-right" className="absolute -left-2.5 top-9 hidden h-5 w-5 text-accent lg:block" /> : null}
                  <span aria-hidden="true" className="mx-auto flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[13px] font-semibold tabular-nums text-white">{index + 1}</span>
                  <span aria-hidden="true" className="mx-auto mt-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-brand shadow-card"><Icon name={step.icon} className="h-7 w-7" /></span>
                  <h3 className="mt-4 text-base font-semibold text-slate-950"><span className="sr-only">Step {index + 1}: </span>{step.title}</h3>
                  <p className="mx-auto mt-1.5 max-w-[15rem] text-sm leading-6 text-slate-600">{step.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-center"><ArrowLink href="/how-it-works">See every step</ArrowLink></p>
          </div>
        </div>
      </section>

      <section className={`${sectionPad} !py-10 lg:!py-14`}>
        <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)]">
          <div id="employers" className={`${cardClass} scroll-mt-24 p-6 sm:p-7`}>
            <p className={eyebrowClass}>For employers</p>
            <h2 className="mt-1.5 text-[22px] font-semibold leading-tight text-slate-950">Benefits for employers</h2>
            <ul className="mt-5 space-y-4">
              {employerPoints.map((point) => (
                <li key={point.title} className="flex gap-3">
                  <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" className="h-3 w-3" /></span>
                  <span><span className="block text-[15px] font-semibold text-slate-950">{point.title}</span><span className="mt-0.5 block text-sm leading-6 text-slate-600">{point.body}</span></span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-6 text-slate-600">Plans and contact-unlock fees are listed in full on one page. <Link href="/pricing" className="font-semibold text-brand hover:underline">See plans and fees</Link></p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/signup/employer" className={buttonClass.primary}>Start hiring<Icon name="arrow-right" /></Link>
              <ArrowLink href="/employers">More for employers</ArrowLink>
            </div>
          </div>
          <PhotoFrame photo={PHOTOS.team} className="hidden min-h-[320px] rounded-3xl shadow-card lg:block" sizes="(min-width: 1024px) 380px, 100vw" />
          <div id="workers" className={`${cardClass} scroll-mt-24 p-6 sm:p-7`}>
            <p className={eyebrowClass}>For workers</p>
            <h2 className="mt-1.5 text-[22px] font-semibold leading-tight text-slate-950">Benefits for workers</h2>
            <ul className="mt-5 space-y-4">
              {workerPoints.map((point) => (
                <li key={point} className="flex gap-3">
                  <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" className="h-3 w-3" /></span>
                  <span className="text-[15px] leading-6 text-slate-800">{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/signup/worker" className={buttonClass.primary}>Get started<Icon name="arrow-right" /></Link>
              <ArrowLink href="/workers">More for workers</ArrowLink>
            </div>
          </div>
        </div>
      </section>

      <MarketingSection id="hiring" band eyebrow="Who you can find" title="Skilled trades and salaried professionals" intro="Each worker says which kind of work they want, daily-wage or salaried, so you only see people looking for what you offer.">
        <PhotoTiles items={categories} />
        <p className="mt-3 text-[13px] text-slate-500">Photographs are illustrative and do not show members of {APP_NAME}.</p>
        <dl className="mt-9 grid gap-8 border-t border-line pt-8 text-sm md:grid-cols-2">
          <div>
            <dt className="font-semibold text-slate-950">Trades employers search for</dt>
            <dd className="mt-2 leading-7 text-slate-600">{TRADE_EXAMPLES.join(" · ")}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-950">In cities across Pakistan</dt>
            <dd className="mt-2 leading-7 text-slate-600">{cities.join(" · ")}</dd>
          </div>
        </dl>
      </MarketingSection>

      <section id="privacy" className="scroll-mt-24">
        <div className={sectionPad}>
          <div className="flex flex-wrap items-center gap-5 rounded-3xl bg-linear-to-r from-brand-deep via-brand-deep to-brand px-6 py-7 shadow-raised sm:px-9">
            <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white"><Icon name="shield" className="h-7 w-7" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[22px] font-semibold leading-tight text-white sm:text-2xl">Your privacy, our priority</h2>
              <p className="mt-1.5 max-w-2xl text-[15px] leading-6 text-brand-soft-strong">Employers judge a profile on skill and experience. A worker&apos;s name, phone, email and CV are shown only to the employer who unlocks them.</p>
            </div>
          </div>
          <div className="mt-8"><VisibilityCompare /></div>
        </div>
      </section>

      <section className="border-t border-line bg-surface">
        <div className={`${sectionPad} grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14`}>
          <div id="questions" className="scroll-mt-24">
            <p className={eyebrowClass}>Questions</p>
            <h2 className={`mt-2 ${h2Class}`}>Common questions</h2>
            <p className="mt-6 flex flex-col items-start gap-3 text-sm">
              <ArrowLink href="/faq">All questions</ArrowLink>
              <Link href="/about" className="font-semibold text-slate-600 hover:text-brand">About us</Link>
              <Link href="/contact" className="font-semibold text-slate-600 hover:text-brand">Contact</Link>
            </p>
          </div>
          <Accordion items={questions} />
        </div>
      </section>
    </main>
  );
}
