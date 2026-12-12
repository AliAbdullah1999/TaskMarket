import Link from "next/link";
import { redirect } from "next/navigation";
import { HeroPhoto, MarketingSection, PHOTOS, PhotoFrame, PhotoTiles, ProfileMock, VisibilityCompare } from "@/components/marketing";
import { Icon, buttonClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { CITIES, TRADE_EXAMPLES } from "@/lib/constants";

// The home page says what the service does. Plans and fees are deliberately left to /pricing.
const employerSteps = [
  { icon: "search", title: "Search by skill", body: "Filter workers by trade, skills, city and years of experience. You see what each person can do." },
  { icon: "lock", title: "Choose your person", body: "Read the profile in full, pick the worker who fits and unlock their name, mobile number, email and CV." },
  { icon: "phone", title: "Hire directly", body: "Call or message the worker yourself. Wages and terms are agreed between the two of you." },
] as const;

const hiringKinds = [
  { icon: "clock", photo: PHOTOS.toolbelt, title: "Daily-wage and task work", body: "An electrician for a day, a painter for one room, a driver for a trip." },
  { icon: "briefcase", photo: PHOTOS.office, title: "Salaried roles", body: "An accountant, a supervisor, an office assistant: people looking for a regular job." },
] as const;

const tradePhotos = [
  { photo: PHOTOS.electrician, label: "Electricians" },
  { photo: PHOTOS.welder, label: "Welders" },
  { photo: PHOTOS.mason, label: "Masons" },
  { photo: PHOTOS.tailor, label: "Tailors" },
  { photo: PHOTOS.cook, label: "Cooks" },
  { photo: PHOTOS.mechanic, label: "Mechanics" },
] as const;

const workerPoints = [
  "Register once and describe your skills and experience",
  "Free: workers never pay anything",
  "Your name and contact details stay hidden until an employer selects you",
  "No applications to send and no emails to keep up with",
];

const questions = [
  { q: "Is this a job board?", a: "No. Employers do not post vacancies and workers do not apply. The employer searches worker profiles and contacts the person they choose." },
  { q: "What can an employer see about a worker?", a: "The technical profile: trade, skills, years of experience, a short summary and city. The worker's name, mobile number, email and CV stay hidden until the employer chooses that worker." },
  { q: "Who agrees the wage?", a: "The employer and the worker, directly. We take no part in wages or terms, and no share of them." },
  { q: "Do you verify workers?", a: "We confirm each account's email address. We do not verify identity, skills or background, so check references as you normally would." },
];

const cities = CITIES.filter((city) => city !== "Remote");

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main>
      <section className="relative isolate overflow-hidden border-b border-line bg-linear-to-br from-white via-brand-soft/60 to-brand-soft">
        <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 -z-20 h-[30rem] w-[30rem] rounded-full bg-brand/10 blur-2xl" />
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-6 lg:py-24">
          <div className="lg:w-[54%]">
            <p className="text-sm font-semibold text-brand">For employers across Pakistan</p>
            <h1 className="mt-3 max-w-xl text-4xl font-bold leading-[1.1] tracking-tight text-slate-950 sm:text-5xl">
              Find the right person for the job.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-700 sm:text-lg">
              Search skilled workers by what they can do, from daily-wage tasks to permanent roles. Pick the person who fits, unlock their contact details and hire them directly.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup?role=EMPLOYER" className={`${buttonClass.primary} min-h-13 px-6 text-base`}>Start hiring<Icon name="arrow-right" className="h-5 w-5" /></Link>
              <Link href="/signup?role=CANDIDATE" className={`${buttonClass.secondary} min-h-13 px-6 text-base`}>Register as a worker</Link>
            </div>
            <p className="mt-3 text-sm text-slate-600">Set up in a couple of minutes. Already have an account? <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link></p>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
              {["Search by skill and city", "Contact only the worker you choose", "Hire directly, no middleman"].map((fact) => (
                <li key={fact} className="inline-flex items-center gap-1.5"><Icon name="check" className="h-4 w-4 text-brand" />{fact}</li>
              ))}
            </ul>
          </div>
          <HeroPhoto photo={PHOTOS.electricianPanel}>
            <p className="absolute inset-x-4 bottom-10 flex items-center gap-3 rounded-2xl bg-white/90 p-3.5 text-sm leading-5 text-slate-700 shadow-card backdrop-blur-sm sm:inset-x-auto sm:right-6 sm:max-w-xs lg:bottom-8 lg:right-8">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft-strong text-brand"><Icon name="lock" className="h-5 w-5" /></span>
              <span><span className="block font-semibold text-slate-950">Skills first</span>A worker&apos;s contact details stay private until you choose them.</span>
            </p>
          </HeroPhoto>
        </div>
      </section>

      <MarketingSection id="how-it-works" eyebrow="How it works" title="Three steps from a need to a person you can call">
        <ol className="grid gap-5 md:grid-cols-3">
          {employerSteps.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-line bg-white p-6 shadow-card">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft-strong text-brand"><Icon name={step.icon} className="h-6 w-6" /></span>
                <span className="text-sm font-semibold text-slate-500">Step {index + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-950">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm"><Link href="/how-it-works" className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">See every step<Icon name="arrow-right" className="h-4 w-4" /></Link></p>
      </MarketingSection>

      <MarketingSection id="hiring" band eyebrow="Who you can find" title="Whoever you need, for however long" intro="Each worker says which kind of work they want, so you only see people looking for what you offer.">
        <ul className="grid gap-5 md:grid-cols-2">
          {hiringKinds.map((kind) => (
            <li key={kind.title} className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
              <PhotoFrame photo={kind.photo} className="aspect-[16/9]" sizes="(min-width: 768px) 600px, 100vw" />
              <div className="flex gap-4 p-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft-strong text-brand"><Icon name={kind.icon} className="h-6 w-6" /></span>
                <div>
                  <h3 className="text-lg font-semibold text-slate-950">{kind.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{kind.body}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <PhotoTiles items={tradePhotos} />
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Search for trades such as</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {TRADE_EXAMPLES.map((trade) => <li key={trade} className="rounded-full border border-line bg-surface-muted px-3.5 py-1.5 text-sm font-medium text-slate-700">{trade}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">In cities across Pakistan</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {cities.map((city) => <li key={city} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-muted px-3.5 py-1.5 text-sm font-medium text-slate-700"><Icon name="pin" className="h-3.5 w-3.5 text-slate-400" />{city}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection id="privacy" eyebrow="Privacy" title="Skills first, identity second" intro="Employers judge a profile on skill and experience. A worker's identity is shown only to the employer who chooses them.">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <VisibilityCompare />
          <ProfileMock />
        </div>
      </MarketingSection>

      <section id="workers" className="mx-auto max-w-7xl scroll-mt-24 px-5 pb-16 sm:px-6">
        <div className="grid items-center gap-10 rounded-3xl border border-line bg-white p-6 shadow-card sm:p-10 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">For workers</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Let employers find you</h2>
            <ul className="mt-5 space-y-3 text-slate-700">
              {workerPoints.map((point) => (
                <li key={point} className="flex gap-2.5"><Icon name="check" className="mt-1 h-4 w-4 text-brand" />{point}</li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/signup?role=CANDIDATE" className={buttonClass.dark}>Register as a worker</Link>
              <Link href="/workers" className="text-sm font-semibold text-brand hover:underline">More for workers</Link>
            </div>
          </div>
          <PhotoFrame photo={PHOTOS.handshake} className="aspect-[16/10] rounded-2xl" />
        </div>
      </section>

      <MarketingSection id="questions" band eyebrow="Got questions?" title="Common questions">
        <div className="max-w-3xl divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {questions.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-slate-900 hover:bg-surface-muted sm:px-6 [&::-webkit-details-marker]:hidden">
                {item.q}
                <Icon name="chevron-down" className="h-5 w-5 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-7 text-slate-700 sm:px-6">{item.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
          <Link href="/faq" className="inline-flex items-center gap-1.5 text-brand hover:underline">All questions<Icon name="arrow-right" className="h-4 w-4" /></Link>
          <Link href="/employers" className="text-brand hover:underline">For employers</Link>
          <Link href="/about" className="text-brand hover:underline">About us</Link>
          <Link href="/contact" className="text-brand hover:underline">Contact</Link>
        </p>
      </MarketingSection>
    </main>
  );
}
