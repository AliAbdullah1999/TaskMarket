import Image from "next/image";
import Link from "next/link";
import { Icon, buttonClass } from "@/components/ui";

type IconName = Parameters<typeof Icon>[0]["name"];

/** Shared building blocks for the public marketing pages (about, how it works, for employers, for workers, FAQ, contact). */

export type Photo = { src: string; alt: string; width: number; height: number };

/**
 * The photographs used on the marketing pages. They are public-domain (CC0) stock photographs,
 * so the alt text describes what is in the picture and never presents the people as our users.
 */
export const PHOTOS = {
  electrician: { src: "/images/trade-electrician.jpg", alt: "An electrician in a hard hat fitting a wall socket", width: 960, height: 639 },
  electricianPanel: { src: "/images/trade-electrician-panel.jpg", alt: "An electrician in blue overalls working at a distribution board", width: 960, height: 639 },
  welder: { src: "/images/trade-welder.jpg", alt: "A welder in a mask and coveralls welding a steel frame", width: 1024, height: 683 },
  mason: { src: "/images/trade-mason.jpg", alt: "A gloved hand loading a cement mixer", width: 960, height: 640 },
  tailor: { src: "/images/trade-tailor.jpg", alt: "A sewing machine with printed fabric and a measuring tape", width: 960, height: 1440 },
  cook: { src: "/images/trade-cook.jpg", alt: "A cook in whites at the pass of a restaurant kitchen", width: 960, height: 640 },
  mechanic: { src: "/images/trade-mechanic.jpg", alt: "A mechanic working underneath a car in a garage", width: 960, height: 640 },
  toolbelt: { src: "/images/trade-toolbelt.jpg", alt: "A tradesman wearing a tool belt with a hammer on a building site", width: 960, height: 640 },
  workbench: { src: "/images/trade-workbench.jpg", alt: "A craftsman's hands at a workbench covered in tools", width: 960, height: 641 },
  siteTeam: { src: "/images/site-team.jpg", alt: "Two site workers in high-visibility vests going over a building plan", width: 960, height: 640 },
  siteSupervisor: { src: "/images/site-supervisor.jpg", alt: "A supervisor in a hard hat walking towards a house under construction with plans in hand", width: 960, height: 639 },
  office: { src: "/images/work-office.jpg", alt: "Hands writing in a ledger and using a desk calculator", width: 960, height: 640 },
  phone: { src: "/images/worker-phone.jpg", alt: "A man in a white shirt using a mobile phone", width: 960, height: 640 },
  handshake: { src: "/images/home-candidates.jpg", alt: "A worker shaking hands with an employer", width: 1400, height: 788 },
  officeDesk: { src: "/images/home-hero.jpg", alt: "A woman working at a laptop in an office", width: 1400, height: 788 },
  team: { src: "/images/home-employers.jpg", alt: "A hiring team talking around a table with laptops", width: 1400, height: 933 },
} as const satisfies Record<string, Photo>;

/**
 * Every photograph gets the same treatment so the pictures match each other and the page:
 * slightly muted colour and a wash of the brand green over the top.
 */
const photoTone = "saturate-[0.85]";
function PhotoWash() {
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-tr from-brand/35 via-brand/10 to-brand/5 mix-blend-multiply" />;
}

/**
 * The photograph of a page hero. On wide screens it fills the right side of the hero and fades
 * into the background, so it reads as part of the page and not as a boxed picture. On phones it
 * sits below the text. It must be placed inside a `relative` section.
 */
export function HeroPhoto({ photo, children }: { photo: Photo; /** A small note laid over the photograph. */ children?: React.ReactNode }) {
  return (
    <div className="relative mt-10 aspect-[4/3] overflow-hidden rounded-3xl [mask-image:linear-gradient(to_bottom,black_70%,transparent)] lg:absolute lg:inset-y-0 lg:right-0 lg:-z-10 lg:mt-0 lg:aspect-auto lg:w-[50%] lg:rounded-none lg:[mask-image:linear-gradient(to_right,transparent,black_55%)]">
      <Image src={photo.src} alt={photo.alt} fill loading="eager" sizes="(min-width: 1024px) 50vw, 100vw" className={`object-cover ${photoTone}`} />
      <PhotoWash />
      {children}
    </div>
  );
}

export function MarketingHero({ eyebrow, title, intro, image, children }: { eyebrow: string; title: string; intro: string; /** A photograph that fades into the right side of the hero on wide screens and sits below the text on phones. */ image?: Photo; children?: React.ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden border-b border-line bg-linear-to-br from-white via-brand-soft/60 to-brand-soft">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 -z-20 h-[30rem] w-[30rem] rounded-full bg-brand/10 blur-2xl" />
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-6 lg:py-20">
        <div className={image ? "lg:w-[54%]" : ""}>
          <p className="text-sm font-semibold text-brand">{eyebrow}</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-[1.1] tracking-tight text-slate-950 sm:text-5xl">{title}</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-700 sm:text-lg">{intro}</p>
          {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
        </div>
        {image ? <HeroPhoto photo={image} /> : null}
      </div>
    </section>
  );
}

/** A photograph in the soft frame the marketing pages share. */
export function PhotoFrame({ photo, className = "aspect-[4/3] rounded-2xl", sizes = "(min-width: 1024px) 540px, 100vw" }: { photo: Photo; /** Shape of the frame: aspect ratio and corner rounding. */ className?: string; sizes?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <Image src={photo.src} alt={photo.alt} fill sizes={sizes} className={`object-cover ${photoTone}`} />
      <PhotoWash />
    </div>
  );
}

/** A grid of photographs with a label over each, used to show the kinds of work on the platform. */
export function PhotoTiles({ items }: { items: readonly { photo: Photo; label: string }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
      {items.map((item) => (
        <li key={item.label} className="relative aspect-[4/3] overflow-hidden rounded-2xl">
          <Image src={item.photo.src} alt={item.photo.alt} fill sizes="(min-width: 1280px) 400px, (min-width: 768px) 33vw, 50vw" className={`object-cover ${photoTone}`} />
          <PhotoWash />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-t from-ink/85 to-transparent" />
          <p className="absolute inset-x-0 bottom-0 px-4 pb-3 text-sm font-semibold text-white sm:text-base">{item.label}</p>
        </li>
      ))}
    </ul>
  );
}

export function MarketingSection({ id, eyebrow, title, intro, band = false, children }: { id?: string; eyebrow?: string; title: string; intro?: string; /** A white full-width band, to separate it from the sections around it. */ band?: boolean; children: React.ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-24 ${band ? "border-y border-line bg-white" : ""}`}>
      <div className="mx-auto max-w-7xl px-5 py-16 sm:px-6">
        {eyebrow ? <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-brand">{eyebrow}</p> : null}
        <h2 className="text-3xl font-bold tracking-tight text-slate-950">{title}</h2>
        {intro ? <p className="mt-2 max-w-2xl leading-7 text-slate-600">{intro}</p> : null}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export type Feature ={ icon: IconName; title: string; body: string };

export function FeatureGrid({ items, columns = 3 }: { items: readonly Feature[]; columns?: 2 | 3 }) {
  return (
    <ul className={`grid gap-5 ${columns === 3 ? "md:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-2"}`}>
      {items.map((item) => (
        <li key={item.title} className="rounded-2xl border border-line bg-white p-6 shadow-card">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft-strong text-brand"><Icon name={item.icon} className="h-6 w-6" /></span>
          <h3 className="mt-4 text-lg font-semibold text-slate-950">{item.title}</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

export type Step = { title: string; body: string };

/** Numbered steps, read top to bottom. */
export function StepList({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="space-y-4">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-4 rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft-strong text-sm font-bold tabular-nums text-brand">{index + 1}</span>
          <div>
            <h3 className="text-base font-semibold text-slate-950"><span className="sr-only">Step {index + 1}: </span>{step.title}</h3>
            <p className="mt-1.5 text-sm leading-6 text-slate-600">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CheckList({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-3 text-slate-700">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5"><Icon name="check" className="mt-1 h-4 w-4 text-brand" />{item}</li>
      ))}
    </ul>
  );
}

/** What an employer can see of a worker, before and after choosing them. Used on several pages, so it is kept in one place. */
export function VisibilityCompare() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="rounded-2xl border border-line bg-white p-6 shadow-card">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700"><Icon name="eye" className="h-5 w-5 text-brand" />While searching</p>
        <h3 className="mt-3 text-lg font-semibold text-slate-950">The technical profile</h3>
        <div className="mt-4"><CheckList items={["Trade and category of work", "Skills", "Years of experience", "A short summary of past work", "City"]} /></div>
      </div>
      <div className="rounded-2xl border border-line bg-white p-6 shadow-card">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700"><Icon name="lock" className="h-5 w-5 text-brand" />Only after the employer chooses the worker</p>
        <h3 className="mt-3 text-lg font-semibold text-slate-950">The contact details</h3>
        <div className="mt-4"><CheckList items={["Full name", "Mobile number", "Email address", "CV, if the worker uploaded one"]} /></div>
      </div>
    </div>
  );
}

/**
 * An illustration of what an employer sees in the search: a worker's technical profile with the
 * contact details still locked. It is labelled as an example because it is not a real person.
 */
export function ProfileMock() {
  return (
    <figure className="mx-auto w-full max-w-md">
      <div className="rounded-3xl border border-line bg-white p-6 shadow-[0_24px_60px_-20px_rgb(16_60_36/0.35)] sm:p-7">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="user" className="h-6 w-6" /></span>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">Worker W-4K7QX2</p>
            <p className="text-xl font-bold tracking-tight text-slate-950">Electrician</p>
            <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />Lahore</span>
              <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="h-4 w-4 text-slate-400" />6 years</span>
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-1.5">
          {["House wiring", "Solar panels", "UPS repair", "DB fitting"].map((skill) => (
            <span key={skill} className="rounded-full bg-surface-sunken px-2.5 py-1 text-xs font-medium text-slate-600">{skill}</span>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">Six years of house and shop wiring. Installs solar systems up to 10 kW and repairs UPS units.</p>
        <ul className="mt-5 divide-y divide-slate-100 rounded-xl border border-line bg-surface-muted text-sm">
          {([["user", "Full name"], ["phone", "Mobile number"], ["mail", "Email address"]] as const).map(([icon, label]) => (
            <li key={label} className="flex items-center gap-3 px-3.5 py-2.5">
              <Icon name={icon} className="h-4 w-4 text-slate-400" />
              <span className="text-slate-700">{label}</span>
              <span aria-hidden="true" className="ml-auto select-none tracking-[0.2em] text-slate-300">•••••••</span>
              <Icon name="lock" className="h-3.5 w-3.5 text-slate-400" />
            </li>
          ))}
        </ul>
        <p className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-brand to-brand-strong text-sm font-semibold text-white"><Icon name="lock" className="h-4 w-4" />Unlock contact details</p>
      </div>
      <figcaption className="mt-3 text-center text-xs text-slate-500">An example of a worker profile as an employer sees it.</figcaption>
    </figure>
  );
}

export function PrimaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={`${buttonClass.primary} min-h-13 px-6 text-base`}>{children}<Icon name="arrow-right" className="h-5 w-5" /></Link>;
}

export function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={`${buttonClass.secondary} min-h-13 px-6 text-base`}>{children}</Link>;
}
