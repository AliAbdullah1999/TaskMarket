import Link from "next/link";
import { redirect } from "next/navigation";
import { Accordion, ArrowLink, CheckList, HeroPhoto, IconTile, MarketingSection, PHOTOS, PhotoFrame, PrimaryLink, SecondaryLink, VisibilityCompare, cardClass, eyebrowClass, h2Class, h3Class, heroClass, sectionPad } from "@/components/marketing";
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
  { icon: "clock", photo: PHOTOS.toolbelt, label: "By the day or the job", title: "Daily-wage and task work", body: "An electrician for a day, a painter for one room, a driver for a trip." },
  { icon: "briefcase", photo: PHOTOS.office, label: "Regular, long-term jobs", title: "Salaried roles", body: "An accountant, a supervisor, an office assistant: people looking for a regular job." },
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
      <section className={heroClass}>
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-6 lg:py-32">
          <div className="lg:w-[52%]">
            <p className={eyebrowClass}>For employers across Pakistan</p>
            <h1 className="mt-5 max-w-xl text-4xl font-semibold leading-[1.06] tracking-[-0.025em] text-slate-950 sm:text-5xl lg:text-[3.5rem]">
              Find the right person for the job.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-[1.6] text-slate-600">
              Search skilled workers by what they can do. Choose the person who fits and hire them directly.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <PrimaryLink href="/signup/employer">Start hiring</PrimaryLink>
              <SecondaryLink href="/signup/worker">Register as a worker</SecondaryLink>
            </div>
            <p className="mt-7 flex items-center gap-2.5 text-sm text-slate-600">
              <Icon name="lock" className="h-4 w-4 text-brand" />
              Skills first. Contact details stay private until you choose.
            </p>
          </div>
          <HeroPhoto photo={PHOTOS.welder} />
        </div>
      </section>

      <MarketingSection id="how-it-works" eyebrow="How it works" title="Three steps from a need to a person you can call">
        <ol className="grid gap-6 md:grid-cols-3">
          {employerSteps.map((step, index) => (
            <li key={step.title} className={`${cardClass} p-7 sm:p-8`}>
              <div className="flex items-start justify-between">
                <IconTile name={step.icon} />
                <span aria-hidden="true" className="text-3xl font-semibold tabular-nums tracking-tight text-slate-300">{String(index + 1).padStart(2, "0")}</span>
              </div>
              <h3 className={`mt-7 ${h3Class}`}><span className="sr-only">Step {index + 1}: </span>{step.title}</h3>
              <p className="mt-3 leading-[1.6] text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10"><ArrowLink href="/how-it-works">See every step</ArrowLink></p>
      </MarketingSection>

      <MarketingSection id="hiring" band eyebrow="Who you can find" title="Whoever you need, for however long" intro="Each worker says which kind of work they want, so you only see people looking for what you offer.">
        <ul className="grid gap-6 md:grid-cols-2">
          {hiringKinds.map((kind) => (
            <li key={kind.title} className={`${cardClass} overflow-hidden`}>
              <PhotoFrame photo={kind.photo} className="aspect-[16/9]" sizes="(min-width: 768px) 600px, 100vw" />
              <div className="p-7 sm:p-8">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-brand"><Icon name={kind.icon} className="h-4 w-4" />{kind.label}</p>
                <h3 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{kind.title}</h3>
                <p className="mt-3 leading-[1.6] text-slate-600">{kind.body}</p>
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-12 grid gap-8 border-t border-line pt-10 text-sm md:grid-cols-2">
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

      <MarketingSection id="privacy" eyebrow="Privacy" title="Skills first, identity second" intro="Employers judge a profile on skill and experience. A worker's identity is shown only to the employer who chooses them.">
        <VisibilityCompare />
      </MarketingSection>

      <section id="workers" className="scroll-mt-24 bg-surface-sunken">
        <div className={`${sectionPad} grid items-center gap-12 lg:grid-cols-2`}>
          <div>
            <p className={eyebrowClass}>For workers</p>
            <h2 className={`mt-4 ${h2Class}`}>Let employers find you</h2>
            <div className="mt-8"><CheckList items={workerPoints} /></div>
            <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
              <Link href="/signup/worker" className={`${buttonClass.secondary} min-h-13 px-7 text-base`}>Register as a worker</Link>
              <ArrowLink href="/workers">More for workers</ArrowLink>
            </div>
          </div>
          <PhotoFrame photo={PHOTOS.handshake} className="aspect-[16/11] rounded-2xl shadow-card" />
        </div>
      </section>

      <MarketingSection id="questions" eyebrow="Got questions?" title="Common questions">
        <div className="max-w-3xl"><Accordion items={questions} /></div>
        <p className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
          <ArrowLink href="/faq">All questions</ArrowLink>
          <Link href="/employers" className="font-semibold text-slate-600 hover:text-brand">For employers</Link>
          <Link href="/about" className="font-semibold text-slate-600 hover:text-brand">About us</Link>
          <Link href="/contact" className="font-semibold text-slate-600 hover:text-brand">Contact</Link>
        </p>
      </MarketingSection>
    </main>
  );
}
