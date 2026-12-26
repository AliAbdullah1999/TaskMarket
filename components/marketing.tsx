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
 * Photographs are shown in their natural colour, lightly toned down so they sit together;
 * no green overlay is laid over them.
 */
const photoTone = "saturate-[0.9]";
function PhotoWash() {
  return null;
}

/** The look of a card on the marketing pages: soft elevation and a hairline, never a heavy border. */
export const cardClass = "rounded-2xl border border-line bg-surface shadow-card";
/** Section headings, sized once so every page has the same hierarchy. */
export const h2Class = "text-[25px] font-bold leading-tight tracking-[-0.02em] text-slate-950 sm:text-[30px]";
export const h3Class = "text-lg font-semibold tracking-tight text-slate-950 sm:text-xl";
export const eyebrowClass = "text-[13px] font-semibold tracking-[0.02em] text-brand";
/** Vertical rhythm between major sections. */
export const sectionPad = "mx-auto max-w-7xl px-5 py-14 sm:px-6 lg:py-20";

/**
 * The photograph of a page hero. On wide screens it fills the right side of the hero and fades
 * into the background, so it reads as part of the page and not as a boxed picture. On phones it
 * sits below the text. It must be placed inside a `relative` section.
 */
export function HeroPhoto({ photo, children }: { photo: Photo; /** A small note laid over the photograph. */ children?: React.ReactNode }) {
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-surface-sunken shadow-raised lg:aspect-[5/4] lg:[clip-path:polygon(14%_0,100%_0,100%_100%,0_100%)]">
      <Image src={photo.src} alt={photo.alt} fill loading="eager" sizes="(min-width: 1024px) 50vw, 100vw" className={`object-cover ${photoTone}`} />
      <PhotoWash />
      {children}
    </div>
  );
}

/** The backdrop every hero shares: stone, with a very quiet warm gradient. */
export const heroClass = "relative overflow-hidden border-b border-brand-soft-strong bg-linear-to-br from-surface via-brand-subtle to-brand-soft-strong";

export function MarketingHero({ eyebrow, title, intro, image, note, children }: { eyebrow: string; title: string; intro: string; /** A photograph that fades into the right side of the hero on wide screens and sits below the text on phones. */ image?: Photo; /** One quiet line under the buttons. */ note?: string; children?: React.ReactNode }) {
  return (
    <section className={heroClass}>
      <div className={`mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:px-6 lg:py-16 ${image ? "lg:grid-cols-2 lg:gap-10" : ""}`}>
        <div>
          <p className={eyebrowClass}>{eyebrow}</p>
          <h1 className="mt-3 max-w-3xl text-[34px] font-bold leading-[1.1] tracking-[-0.025em] text-slate-950 sm:text-[44px] lg:text-[3rem]">{title}</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-[1.6] text-slate-700">{intro}</p>
          {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
          {note ? <p className="mt-5 text-sm text-slate-500">{note}</p> : null}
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
    <ul className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3">
      {items.map((item) => (
        <li key={item.label} className="relative aspect-[4/5] overflow-hidden rounded-2xl shadow-card sm:aspect-[4/3]">
          <Image src={item.photo.src} alt={item.photo.alt} fill sizes="(min-width: 1280px) 400px, (min-width: 768px) 33vw, 50vw" className={`object-cover ${photoTone}`} />
          <PhotoWash />
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-slate-950/80 to-transparent" />
          <p className="absolute inset-x-0 bottom-0 px-5 pb-4 text-base font-semibold tracking-tight text-white sm:text-lg">{item.label}</p>
        </li>
      ))}
    </ul>
  );
}

export function MarketingSection({ id, eyebrow, title, intro, band = false, children }: { id?: string; eyebrow?: string; title: string; intro?: string; /** A full-width band in a slightly deeper stone, to separate it from the sections around it. */ band?: boolean; children: React.ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-24 ${band ? "border-y border-brand-soft-strong bg-linear-to-b from-brand-subtle to-brand-soft" : ""}`}>
      <div className={sectionPad}>
        {eyebrow ? <p className={`mb-2 ${eyebrowClass}`}>{eyebrow}</p> : null}
        <h2 className={`max-w-3xl ${h2Class}`}>{title}</h2>
        {intro ? <p className="mt-3 max-w-2xl text-[17px] leading-[1.6] text-slate-600">{intro}</p> : null}
        <div className="mt-9">{children}</div>
      </div>
    </section>
  );
}

/** The square that holds an icon at the top of a card. */
export function IconTile({ name }: { name: IconName }) {
  return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Icon name={name} className="h-6 w-6" /></span>;
}

export type Feature ={ icon: IconName; title: string; body: string };

export function FeatureGrid({ items, columns = 3 }: { items: readonly Feature[]; columns?: 2 | 3 | 4 }) {
  const grid = { 2: "md:grid-cols-2", 3: "md:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[columns];
  return (
    <ul className={`grid gap-6 ${grid}`}>
      {items.map((item) => (
        <li key={item.title} className={`${cardClass} p-6`}>
          <IconTile name={item.icon} />
          <h3 className={`mt-5 ${h3Class}`}>{item.title}</h3>
          <p className="mt-2 text-[15px] leading-[1.6] text-slate-600">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

export type Step = { title: string; body: string };

/**
 * Numbered steps on a vertical timeline, read top to bottom. The `quiet` version is lighter,
 * for the shorter worker steps.
 */
export function StepList({ steps, quiet = false }: { steps: readonly Step[]; quiet?: boolean }) {
  return (
    <ol className="relative">
      <span aria-hidden="true" className="absolute bottom-6 left-6 top-6 w-px bg-line" />
      {steps.map((step, index) => (
        <li key={step.title} className="relative flex gap-5 pb-8 last:pb-0">
          <span aria-hidden="true" className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ring-4 ring-background ${quiet ? "bg-brand-soft-strong text-brand" : "bg-brand text-white"}`}>
            {String(index + 1).padStart(2, "0")}
          </span>
          <div className="pt-2">
            <h3 className={h3Class}><span className="sr-only">Step {index + 1}: </span>{step.title}</h3>
            <p className="mt-2 max-w-xl leading-[1.6] text-slate-600">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CheckList({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-3.5 text-slate-700">
      {items.map((item) => (
        <li key={item} className="flex gap-3"><span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Icon name="check" className="h-3 w-3" /></span>{item}</li>
      ))}
    </ul>
  );
}

/**
 * What an employer can see of a worker, before and after choosing them. It is the heart of the
 * service, so the two halves look different on purpose: the open profile is white, the protected
 * contact details sit on the soft brand blue with a lock on every line. Used on several pages, so it is kept in one place.
 */
export function VisibilityCompare() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className={`${cardClass} p-6 sm:p-8`}>
        <p className="inline-flex items-center gap-2.5 text-sm font-semibold text-brand"><Icon name="eye" className="h-5 w-5" />While searching</p>
        <h3 className="mt-4 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">The technical profile</h3>
        <p className="mt-2 text-slate-600">Open to every employer with a plan.</p>
        <div className="mt-6"><CheckList items={["Trade and category of work", "Skills", "Years of experience", "A short summary of past work", "City"]} /></div>
      </div>
      <div className="rounded-2xl border border-brand-soft-strong bg-brand-soft p-6 sm:p-8">
        <p className="inline-flex items-center gap-2.5 text-sm font-semibold text-brand-ink"><Icon name="lock" className="h-5 w-5" />Only after the employer chooses the worker</p>
        <h3 className="mt-4 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">The contact details</h3>
        <p className="mt-2 text-slate-700">Private until one employer unlocks them.</p>
        <ul className="mt-6 space-y-3.5 text-slate-800">
          {["Full name", "Mobile number", "Email address", "CV, if the worker uploaded one"].map((item) => (
            <li key={item} className="flex gap-3"><Icon name="lock" className="mt-1.5 h-4 w-4 text-brand" />{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Questions that open in place. The answer can be plain text or marked-up content. */
export function Accordion({ items }: { items: readonly { q: string; a: React.ReactNode }[] }) {
  return (
    <div className={`${cardClass} divide-y divide-line overflow-hidden`}>
      {items.map((item) => (
        <details key={item.q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 px-5 py-4 text-left text-base font-semibold text-slate-950 hover:bg-surface-muted sm:px-6 [&::-webkit-details-marker]:hidden">
            {item.q}
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand transition-transform group-open:rotate-180"><Icon name="chevron-down" className="h-4 w-4" /></span>
          </summary>
          <div className="px-5 pb-5 leading-[1.6] text-slate-600 sm:px-6 sm:pr-20">{item.a}</div>
        </details>
      ))}
    </div>
  );
}

/** Short statements on a deep navy band, for promises the reader can rely on. */
export function DarkBand({ id, title, items }: { id: string; title: string; items: readonly { title: string; body: string }[] }) {
  return (
    <section aria-labelledby={id}>
      <div className={sectionPad}>
        <div className="rounded-3xl bg-linear-to-r from-brand-deep via-brand-deep to-brand px-6 py-9 shadow-raised sm:px-10 sm:py-11">
          <h2 id={id} className="max-w-3xl text-[25px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[30px]">{title}</h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item) => (
              <li key={item.title} className="rounded-2xl bg-white/10 p-5 ring-1 ring-inset ring-white/15">
                <p className="text-lg font-semibold tracking-tight text-white">{item.title}</p>
                <p className="mt-2 text-[15px] leading-[1.6] text-brand-soft-strong">{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function PrimaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={`${buttonClass.primary} !min-h-12 !px-6 text-[15px]`}>{children}<Icon name="arrow-right" className="h-5 w-5" /></Link>;
}

export function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={`${buttonClass.secondary} !min-h-12 !px-6 text-[15px]`}>{children}</Link>;
}

/** A quiet text link with an arrow, for "read more" at the end of a section. */
export function ArrowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="group inline-flex items-center gap-2 border-b border-brand/30 pb-0.5 font-semibold text-brand hover:border-brand">{children}<Icon name="arrow-right" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link>;
}
