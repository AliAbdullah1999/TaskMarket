import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Accordion, ArrowLink, PHOTOS, eyebrowClass, h2Class, sectionPad } from "@/components/marketing";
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

const heroFacts = [
  { icon: "lock", title: "Private until unlocked", body: "Name, phone, email and CV stay hidden." },
  { icon: "check", title: "Free for workers", body: "Workers never pay anything." },
  { icon: "phone", title: "Direct contact", body: "Wages and terms are agreed between you." },
] as const;

const employerPoints = [
  { title: "Search, don't advertise", body: "There is no vacancy to write and no pile of applications to read. You look for the skill and open the profiles that fit." },
  { title: "Judge the work first", body: "Every profile shows trade, skills, experience and a summary of past work before you pay anything for a contact." },
  { title: "Pay for the contact you want", body: "A yearly plan opens the search. A service fee applies only when you unlock one worker's contact details." },
] as const;

const workerPoints = [
  { title: "One profile, no applications", body: "Create your profile once and describe your skills and experience. Employers come to you." },
  { title: "Free for workers", body: "Workers never pay anything." },
  { title: "Private until you are chosen", body: "Your name and contact details stay private until an employer unlocks them." },
  { title: "You stay in control", body: "Hide your profile whenever you are not looking for work." },
] as const;

const categories = [
  { photo: PHOTOS.electrician, label: "Electricians" },
  { photo: PHOTOS.welder, label: "Welders and fabricators" },
  { photo: PHOTOS.tailor, label: "Tailors" },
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

const openDetails = ["Trade and category of work", "Skills", "Years of experience", "A short summary of past work", "City"];
const privateDetails = ["Full name", "Mobile number", "Email address", "CV, if the worker uploaded one"];

/** A link on a dark background, with the same moving arrow as ArrowLink. */
const lightLinkClass = "group inline-flex items-center gap-2 border-b border-white/40 pb-0.5 font-semibold text-white hover:border-white";
const iconChipClass = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl";

/** A small drawing of a search result, laid over the hero photograph. It shows no real person. */
function ProfilePreview() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-line bg-surface p-4 shadow-raised">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">Worker W-7K2M9Q</p>
          <p className="mt-0.5 text-[15px] font-semibold text-slate-950">House and industrial electrician</p>
        </div>
        <span className="whitespace-nowrap rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">Daily-wage</span>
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
      {/* Hero */}
      <section className="relative isolate overflow-hidden border-b border-brand-soft-strong bg-linear-to-b from-surface via-brand-subtle to-brand-soft">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(29_95_180/0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgb(29_95_180/0.07)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_75%_75%_at_75%_25%,black,transparent)]" />
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-40 -z-10 h-[32rem] w-[32rem] rounded-full bg-accent/35 blur-3xl" />
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-soft-strong bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-brand shadow-card">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600" />For employers and skilled workers in Pakistan
            </p>
            <h1 className="mt-5 max-w-xl text-[38px] font-bold leading-[1.06] tracking-[-0.03em] text-slate-950 sm:text-[50px] lg:text-[3.6rem]">
              Find skilled people.<br /><span className="text-brand">Connect directly.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[17px] leading-[1.65] text-slate-700 sm:text-lg">
              Discover workers and professionals across Pakistan. Review their skills and experience before unlocking their contact details.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup/employer" className={`${buttonClass.primary} !min-h-12 !px-6 text-[15px] shadow-card`}>Find skilled workers<Icon name="arrow-right" /></Link>
              <Link href="/signup/worker" className={`${buttonClass.secondary} !min-h-12 !px-6 text-[15px]`}>Create a free profile</Link>
            </div>
            <ul className="mt-10 grid gap-5 border-t border-brand-soft-strong pt-7 sm:grid-cols-3">
              {heroFacts.map((fact) => (
                <li key={fact.title} className="flex gap-3 sm:block">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand shadow-card"><Icon name={fact.icon} className="h-[18px] w-[18px]" /></span>
                  <span className="block sm:mt-3">
                    <span className="block text-sm font-semibold text-slate-950">{fact.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-5 text-slate-600">{fact.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] shadow-raised ring-1 ring-brand-deep/10 lg:aspect-[5/4]">
              <Image src={PHOTOS.electrician.src} alt={PHOTOS.electrician.alt} fill loading="eager" sizes="(min-width: 1024px) 600px, 100vw" className="object-cover saturate-[0.9]" />
              <span aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-brand-deep/35 via-transparent to-transparent" />
            </div>
            <p className="absolute right-4 top-4 inline-flex items-center gap-2 rounded-full bg-surface/95 px-3.5 py-2 text-xs font-semibold text-brand-ink shadow-card">
              <Icon name="eye" className="text-brand" />Skills and experience shown first
            </p>
            <div className="relative mx-3 -mt-14 sm:absolute sm:-left-6 sm:bottom-8 sm:mx-0 sm:mt-0 sm:w-[19.5rem]"><ProfilePreview /></div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-24 bg-surface">
        <div className={sectionPad}>
          <div className="mx-auto max-w-2xl text-center">
            <p className={eyebrowClass}>How it works</p>
            <h2 className={`mt-2 ${h2Class}`}>How {APP_NAME} works</h2>
            <p className="mt-3 text-[17px] leading-[1.6] text-slate-600">Four steps from a search to a direct conversation. No vacancy to post and no applications to read.</p>
          </div>
          <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.title} className="relative overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-brand-soft-strong hover:shadow-raised">
                <span aria-hidden="true" className="absolute right-5 top-4 text-[44px] font-bold leading-none tracking-tight tabular-nums text-brand-soft-strong">0{index + 1}</span>
                <span aria-hidden="true" className={`${iconChipClass} bg-brand text-white shadow-card`}><Icon name={step.icon} className="h-[22px] w-[22px]" /></span>
                <h3 className="mt-5 text-[17px] font-semibold text-slate-950"><span className="sr-only">Step {index + 1}: </span>{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-9 text-center"><ArrowLink href="/how-it-works">See every step</ArrowLink></p>
        </div>
      </section>

      {/* The two sides */}
      <section className="border-y border-line bg-surface-muted">
        <div className={sectionPad}>
          <div className="max-w-2xl">
            <p className={eyebrowClass}>Who it is for</p>
            <h2 className={`mt-2 ${h2Class}`}>One service, two sides of a hiring</h2>
            <p className="mt-3 text-[17px] leading-[1.6] text-slate-600">Employers look for a skill. Workers are found for what they can do.</p>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article id="employers" className="relative isolate flex scroll-mt-24 flex-col overflow-hidden rounded-3xl bg-linear-to-br from-brand-deep via-brand-deep to-brand-strong p-7 text-white shadow-raised sm:p-9">
              <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-brand/50 blur-3xl" />
              <div className="flex items-center gap-3.5">
                <span aria-hidden="true" className={`${iconChipClass} bg-white/10 text-white ring-1 ring-white/15`}><Icon name="building" className="h-[22px] w-[22px]" /></span>
                <p className="text-[13px] font-semibold tracking-[0.02em] text-accent">For employers</p>
              </div>
              <h3 className="mt-5 text-2xl font-bold leading-tight tracking-[-0.02em] sm:text-[26px]">Hire by skill, not by advert</h3>
              <ul className="mt-6 space-y-5">
                {employerPoints.map((point) => (
                  <li key={point.title} className="flex gap-3.5">
                    <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><Icon name="check" className="h-3 w-3" /></span>
                    <span><span className="block text-[15px] font-semibold text-white">{point.title}</span><span className="mt-1 block text-sm leading-6 text-brand-soft-strong">{point.body}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-sm leading-6 text-brand-soft-strong">Plans and contact-unlock fees are listed in full on one page. <Link href="/pricing" className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">See plans and fees</Link></p>
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-8">
                <Link href="/signup/employer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-brand-deep transition-colors hover:bg-brand-soft">Start hiring<Icon name="arrow-right" /></Link>
                <Link href="/employers" className={lightLinkClass}>More for employers<Icon name="arrow-right" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link>
              </div>
            </article>

            <article id="workers" className="flex scroll-mt-24 flex-col rounded-3xl border border-brand-soft-strong bg-surface p-7 shadow-card sm:p-9">
              <div className="flex items-center gap-3.5">
                <span aria-hidden="true" className={`${iconChipClass} bg-brand-soft text-brand`}><Icon name="user" className="h-[22px] w-[22px]" /></span>
                <p className={eyebrowClass}>For workers</p>
              </div>
              <h3 className="mt-5 text-2xl font-bold leading-tight tracking-[-0.02em] text-slate-950 sm:text-[26px]">Be found for what you can do</h3>
              <ul className="mt-6 space-y-5">
                {workerPoints.map((point) => (
                  <li key={point.title} className="flex gap-3.5">
                    <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" className="h-3 w-3" /></span>
                    <span><span className="block text-[15px] font-semibold text-slate-950">{point.title}</span><span className="mt-1 block text-sm leading-6 text-slate-600">{point.body}</span></span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-8">
                <Link href="/signup/worker" className={buttonClass.primary}>Get started<Icon name="arrow-right" /></Link>
                <ArrowLink href="/workers">More for workers</ArrowLink>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Who you can find */}
      <section id="hiring" className="scroll-mt-24 bg-surface">
        <div className={sectionPad}>
          <div className="max-w-2xl">
            <p className={eyebrowClass}>Who you can find</p>
            <h2 className={`mt-2 ${h2Class}`}>Skilled trades and salaried professionals</h2>
            <p className="mt-3 text-[17px] leading-[1.6] text-slate-600">Each worker says which kind of work they want, daily-wage or salaried, so you only see people looking for what you offer.</p>
          </div>
          <ul className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:gap-5">
            {categories.map((item) => (
              <li key={item.label} className="group relative aspect-[4/5] overflow-hidden rounded-2xl shadow-card sm:aspect-[4/3]">
                <Image src={item.photo.src} alt={item.photo.alt} fill sizes="(min-width: 1280px) 400px, (min-width: 768px) 33vw, 50vw" className="object-cover saturate-[0.9] transition-transform duration-500 group-hover:scale-105" />
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-brand-deep/90 via-brand-deep/35 to-transparent" />
                <p className="absolute inset-x-0 bottom-0 px-4 pb-4 text-[15px] font-semibold tracking-tight text-white sm:px-5 sm:text-lg">{item.label}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] text-slate-500">Photographs are illustrative and do not show members of {APP_NAME}.</p>

          <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <div className="rounded-2xl border border-line bg-surface-muted p-6 sm:p-7">
              <div className="flex items-center gap-3.5">
                <span aria-hidden="true" className={`${iconChipClass} bg-brand-soft text-brand`}><Icon name="briefcase" className="h-[22px] w-[22px]" /></span>
                <h3 className="text-[17px] font-semibold text-slate-950">Trades employers search for</h3>
              </div>
              <ul className="mt-5 flex flex-wrap gap-2">
                {TRADE_EXAMPLES.map((trade) => <li key={trade} className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-slate-700 shadow-[0_1px_1px_rgb(18_41_74/0.04)]">{trade}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-brand-soft-strong bg-brand-subtle p-6 sm:p-7">
              <div className="flex items-center gap-3.5">
                <span aria-hidden="true" className={`${iconChipClass} bg-brand text-white`}><Icon name="pin" className="h-[22px] w-[22px]" /></span>
                <h3 className="text-[17px] font-semibold text-slate-950">In cities across Pakistan</h3>
              </div>
              <ul className="mt-5 flex flex-wrap gap-2">
                {cities.map((city) => <li key={city} className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-sm font-medium text-brand-ink ring-1 ring-brand-soft-strong"><Icon name="pin" className="h-3.5 w-3.5 text-brand" />{city}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section id="privacy" className="relative isolate scroll-mt-24 overflow-hidden bg-linear-to-br from-brand-deep via-brand-deep to-brand-strong text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 bottom-0 -z-10 h-96 w-96 rounded-full bg-brand/40 blur-3xl" />
        <div className={`${sectionPad} grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center lg:gap-14`}>
          <div>
            <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/15"><Icon name="shield" className="h-7 w-7" /></span>
            <h2 className="mt-6 text-[25px] font-bold leading-tight tracking-[-0.02em] sm:text-[30px]">Your privacy, our priority</h2>
            <p className="mt-4 max-w-md text-[17px] leading-[1.6] text-brand-soft-strong">Employers judge a profile on skill and experience. A worker&apos;s name, phone, email and CV are shown only to the employer who unlocks them.</p>
            <p className="mt-7"><Link href="/how-it-works" className={lightLinkClass}>See how unlocking works<Icon name="arrow-right" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link></p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl bg-surface p-6 text-slate-900 shadow-raised sm:p-7">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-brand"><Icon name="eye" className="h-[18px] w-[18px]" />While searching</p>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">The technical profile</h3>
              <p className="mt-1.5 text-sm text-slate-600">Open to every employer with a plan.</p>
              <ul className="mt-5 space-y-3 text-[15px] text-slate-800">
                {openDetails.map((item) => (
                  <li key={item} className="flex gap-3"><span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" className="h-3 w-3" /></span>{item}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/[0.08] p-6 sm:p-7">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="lock" className="h-[18px] w-[18px]" />Only after the employer chooses the worker</p>
              <h3 className="mt-3 text-xl font-semibold tracking-tight text-white">The contact details</h3>
              <p className="mt-1.5 text-sm text-brand-soft-strong">Private until one employer unlocks them.</p>
              <ul className="mt-5 space-y-3 text-[15px] text-white">
                {privateDetails.map((item) => (
                  <li key={item} className="flex gap-3"><span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"><Icon name="lock" className="h-3 w-3" /></span>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Questions */}
      <section className="bg-surface">
        <div className={`${sectionPad} grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14`}>
          <div id="questions" className="scroll-mt-24">
            <p className={eyebrowClass}>Questions</p>
            <h2 className={`mt-2 ${h2Class}`}>Common questions</h2>
            <p className="mt-3 max-w-sm text-[17px] leading-[1.6] text-slate-600">The short answers. The full list covers plans, payments and safety.</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <ArrowLink href="/faq">All questions</ArrowLink>
              <Link href="/about" className="font-semibold text-slate-600 hover:text-brand">About us</Link>
              <Link href="/contact" className="font-semibold text-slate-600 hover:text-brand">Contact</Link>
            </div>
          </div>
          <Accordion items={questions} />
        </div>
      </section>
    </main>
  );
}
