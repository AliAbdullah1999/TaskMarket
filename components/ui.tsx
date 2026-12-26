import Link from "next/link";
import { initials, toneClasses } from "@/lib/format";

export const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-surface px-3.5 py-2 text-[15px] text-slate-900 outline-none placeholder:text-slate-400 transition hover:border-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:bg-surface-sunken disabled:text-slate-500";

/** The padding every signed-in page shares. Add a max-width. */
export const workspaceMain = "mx-auto w-full px-4 py-8 sm:px-8 lg:py-10";
/** The small heading at the top of a panel. */
export const panelLabel = "text-[15px] font-semibold text-slate-900";

export const labelClass = "mb-1.5 block text-sm font-medium text-slate-800";

/**
 * The one definition of how buttons look. Use it for links that act as buttons;
 * form buttons use SubmitButton, which shares these shapes.
 */
const buttonBase = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold";
export const buttonClass = {
  primary: `${buttonBase} bg-brand text-white hover:bg-brand-strong`,
  secondary: `${buttonBase} border border-brand/45 bg-surface text-brand hover:border-brand hover:bg-brand-soft`,
  /** A quiet action beside a stronger one. */
  tertiary: `${buttonBase} text-brand hover:bg-brand-soft`,
  /** Deleting, rejecting, suspending. */
  destructive: `${buttonBase} bg-rose-600 text-white hover:bg-rose-700`,
  /** Older name for the strongest button; it is the primary button. */
  dark: `${buttonBase} bg-brand text-white hover:bg-brand-strong`,
};
/** Add to a buttonClass for the two other sizes: small (36px) and large (48px). */
export const buttonSize = { sm: "!min-h-9 !px-3.5 !py-1.5 text-[13px]", lg: "!min-h-12 !px-6 text-[15px]" };
/** A text link that reads as an action, with room for a trailing icon. */
export const linkClass = "inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-strong hover:underline";

const iconPaths = {
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  "arrow-right": <path d="M5 12h14M13 6l6 6-6 6" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  pin: <><path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14.5h2" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-1a7 7 0 0 1 14 0v1" /></>,
  phone: <path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  "eye-off": <><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.1 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10 10 0 0 0 4.3-1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2" /></>,
  trend: <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
  file: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /></>,
  message: <path d="M4 5h16v11H9l-5 4z" />,
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  inbox: <><path d="M4 13 6.5 5h11L20 13v6H4z" /><path d="M4 13h5a3 3 0 0 0 6 0h5" /></>,
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.6v1" /></>,
  shield: <><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  bookmark: <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  alert: <><path d="M12 4 3 19h18z" /><path d="M12 10v4M12 16.5v.5" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4h11l-1.5 4L16 12H5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
  plan: <><path d="M4 5h16v14H4zM8 9h8M8 13h5" /><path d="m15 16 1.5 1.5L19 15" /></>,
  "chevron-right": <path d="m9 6 6 6-6 6" />,
  "arrow-left": <path d="M19 12H5M11 6l-6 6 6 6" />,
  download: <><path d="M12 4v11M7 11l5 5 5-5" /><path d="M5 20h14" /></>,
  upload: <><path d="M12 16V5M7 9l5-5 5 5" /><path d="M5 20h14" /></>,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m4 17 5-4 4 3 3-2 4 3" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 8-8M16 7l2 2M14 9l1.5 1.5" /></>,
  trash: <><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></>,
} as const;
export type IconName = keyof typeof iconPaths;

/**
 * Small line icons drawn inline, so no icon font or external file is loaded. An icon is 16px
 * unless the class names give it a size; a class that only sets a colour keeps the 16px.
 */
export function Icon({ name, className = "" }: { name: keyof typeof iconPaths; className?: string }) {
  const sized = /(^|\s)!?(h|w|size)-/.test(className) ? className : `h-4 w-4 ${className}`;
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${sized}`}>
      {iconPaths[name]}
    </svg>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className={labelClass}>{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-[13px] leading-5 text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Badge({ tone, children }: { tone: keyof typeof toneClasses; children: React.ReactNode }) {
  const dotClasses = {
    green: "bg-emerald-600",
    amber: "bg-amber-600",
    red: "bg-rose-600",
    blue: "bg-sky-600",
    slate: "bg-slate-500",
  }[tone];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${toneClasses[tone]}`}>
      <span aria-hidden="true" className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotClasses}`} />
      {children}
    </span>
  );
}

export function Card({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6 ${className}`}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-brand">{eyebrow}</p>
        <h1 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.02em] text-slate-950 sm:text-[30px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[15px] leading-[1.6] text-slate-600">{description}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-3">{action}</div> : null}
    </div>
  );
}

/** Where this page sits, as links back up. The last item is the page being shown. */
export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px]">
        {items.map((item, index) => (
          <li key={item.label} className="flex min-w-0 items-center gap-1.5">
            {index ? <Icon name="chevron-right" className="h-3.5 w-3.5 text-slate-400" /> : null}
            {item.href ? <Link href={item.href} className="inline-flex min-h-8 items-center font-medium text-brand hover:text-brand-strong hover:underline">{item.label}</Link> : <span aria-current="page" className="truncate text-slate-600">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * A titled block of a signed-in page: a light-blue heading strip, then the content.
 * `flush` leaves the content unpadded, for a list or table that runs edge to edge.
 */
export function Panel({ title, description, action, icon, children, id, flush = false, className = "" }: { title: string; description?: React.ReactNode; action?: React.ReactNode; icon?: IconName; children: React.ReactNode; id?: string; flush?: boolean; className?: string }) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-card ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {icon ? <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name={icon} className="h-[18px] w-[18px]" /></span> : null}
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-950">{title}</h2>
            {description ? <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{description}</p> : null}
          </div>
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      <div className={flush ? "" : "p-5 sm:p-6"}>{children}</div>
    </section>
  );
}

/**
 * One numbered part of a long form: a heading strip, then the fields. It is a group, not a
 * form, so several of them can sit inside one form and be saved together.
 */
export function FormSection({ step, title, description, children, id }: { step?: number; title: string; description?: string; children: React.ReactNode; id: string }) {
  return (
    <section id={id} role="group" aria-labelledby={`${id}-title`} className="scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
        {step ? <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">{step}</span> : null}
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold text-slate-950">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{description}</p> : null}
        </div>
      </div>
      <div className="space-y-5 p-5 sm:p-6">{children}</div>
    </section>
  );
}

/** The box around a row of list filters. Lay the controls out with a grid or flex class. */
export const filterBarClass = "mb-6 rounded-2xl border border-line bg-surface p-4 shadow-card";

export function Avatar({ name, size = "md" }: { name: string; size?: "xs" | "sm" | "md" | "lg" }) {
  const sizes = { xs: "h-8 w-8 text-[11px]", sm: "h-9 w-9 text-xs", md: "h-12 w-12 text-sm", lg: "h-16 w-16 text-lg" }[size];
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full bg-brand-soft-strong font-semibold text-brand-deep ${sizes}`} aria-hidden>
      {initials(name)}
    </div>
  );
}

/** Square monogram that stands in for a company logo. */
export function CompanyMark({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const sizes = { md: "h-11 w-11 text-sm", lg: "h-14 w-14 text-base" }[size];
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-lg border border-line bg-surface-sunken font-semibold text-slate-700 ${sizes}`} aria-hidden>
      {initials(name)}
    </div>
  );
}

export function EmptyState({ title, description, href, cta }: { title: string; description: string; href?: string; cta?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="inbox" className="h-5 w-5" /></span>
      <h3 className="text-base font-semibold tracking-tight text-slate-900">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">{description}</p>
      {href && cta ? <Link href={href} className={`${buttonClass.primary} mt-5`}>{cta}</Link> : null}
    </div>
  );
}

const noticeTones = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-950",
  info: "border-sky-200 bg-sky-50 text-sky-950",
  warning: "border-amber-200 bg-amber-50 text-amber-950",
  error: "border-rose-200 bg-rose-50 text-rose-950",
};

export function Notice({ tone = "info", title, children, className = "" }: { tone?: keyof typeof noticeTones; title?: string; children?: React.ReactNode; className?: string }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-lg border p-4 text-sm leading-6 ${noticeTones[tone]} ${className}`}>
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
    </div>
  );
}

/**
 * One number with its name and what it counts. With `href` the whole tile is a link to the
 * records behind the number. `tone="attention"` marks a number that is waiting for someone.
 */
export function StatTile({ label, value, hint, icon, href, tone = "plain" }: { label: string; value: string; hint?: string; icon?: IconName; href?: string; tone?: "plain" | "attention" }) {
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        {icon ? <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${tone === "attention" ? "bg-amber-50 text-amber-700" : "bg-brand-soft text-brand"}`}><Icon name={icon} className="h-[18px] w-[18px]" /></span> : null}
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
      <p className="mt-3 text-[22px] font-bold leading-tight text-slate-950 tabular-nums sm:text-[28px]">{value}</p>
      {hint ? <p className="mt-1.5 text-[13px] leading-5 text-slate-500">{hint}</p> : null}
    </>
  );
  const box = "block h-full rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5";
  return href ? <Link href={href} className={`${box} hover:border-brand/40 hover:shadow-raised`}>{body}</Link> : <div className={box}>{body}</div>;
}

/** A grey block that stands in for content while a page loads. Size it with a class. */
export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

/** The loading view of a signed-in page: a heading, a row of tiles and a panel. */
export function PageSkeleton({ tiles = 4 }: { tiles?: number }) {
  return (
    <main className={`${workspaceMain} max-w-7xl`} aria-busy="true">
      <p className="sr-only" role="status">Loading…</p>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-3 h-9 w-72 max-w-full" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      {tiles ? <div className="mt-8 grid grid-cols-2 gap-4 xl:grid-cols-4">{Array.from({ length: tiles }, (_, index) => <Skeleton key={index} className="h-28 w-full !rounded-2xl" />)}</div> : null}
      <Skeleton className="mt-6 h-72 w-full !rounded-2xl" />
    </main>
  );
}

/**
 * Shared table look. Wrap a <table className={tableClass}> in <div className={tableWrapClass}>;
 * on a narrow screen the table scrolls sideways inside its own box and the page does not.
 */
export const tableWrapClass = "overflow-x-auto rounded-2xl border border-line bg-surface shadow-card";
export const tableClass = "w-full min-w-[640px] text-left text-sm [&_tbody_tr]:border-t [&_tbody_tr]:border-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_th]:bg-surface-muted [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-[13px] [&_th]:font-semibold [&_th]:text-slate-600";

/** Wraps one input or select and draws an icon inside its left edge. The control needs the `pl-11` class. */
export function WithIcon({ icon, children }: { icon: keyof typeof iconPaths; children: React.ReactNode }) {
  return (
    <span className="relative block">
      <Icon name={icon} className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
      {children}
    </span>
  );
}
