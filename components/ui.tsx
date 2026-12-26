import Link from "next/link";
import { initials, toneClasses } from "@/lib/format";

export const inputClass =
  "w-full rounded-xl border border-slate-300 bg-surface px-3.5 py-2.5 text-[15px] text-slate-900 outline-none placeholder:text-slate-400 transition focus:border-brand focus:ring-4 focus:ring-brand/15";

/** The padding every signed-in page shares. Add a max-width. */
export const workspaceMain = "mx-auto w-full px-5 py-10 sm:px-8 lg:py-14";
/** The small heading at the top of a panel. */
export const panelLabel = "text-xs font-semibold uppercase tracking-[0.14em] text-slate-500";

export const labelClass = "mb-1.5 block text-sm font-medium text-slate-800";

/**
 * The one definition of how buttons look. Use it for links that act as buttons;
 * form buttons use SubmitButton, which shares these shapes.
 */
const buttonBase = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold";
export const buttonClass = {
  primary: `${buttonBase} bg-brand text-white hover:bg-brand-strong active:translate-y-px`,
  secondary: `${buttonBase} border border-slate-300 bg-surface text-slate-900 hover:border-brand hover:text-brand active:translate-y-px`,
  dark: `${buttonBase} bg-ink text-white hover:bg-brand active:translate-y-px`,
};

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
} as const;

/** Small line icons drawn inline, so no icon font or external file is loaded. */
export function Icon({ name, className = "h-4 w-4" }: { name: keyof typeof iconPaths; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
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
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-slate-500">{hint}</span> : null}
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
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${toneClasses[tone]}`}>
      <span aria-hidden="true" className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotClasses}`} />
      {children}
    </span>
  );
}

export function Card({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`rounded-2xl bg-surface p-6 shadow-card ring-1 ring-line/70 sm:p-7 ${className}`}>{children}</div>;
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
    <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{title}</h1>
        {description ? <p className="mt-3 max-w-2xl leading-[1.6] text-slate-600">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "xs" | "sm" | "md" | "lg" }) {
  const sizes = { xs: "h-8 w-8 text-[11px]", sm: "h-9 w-9 text-xs", md: "h-12 w-12 text-sm", lg: "h-16 w-16 text-lg" }[size];
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand-ink ${sizes}`} aria-hidden>
      {initials(name)}
    </div>
  );
}

/** Square monogram that stands in for a company logo. */
export function CompanyMark({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const sizes = { md: "h-11 w-11 text-sm", lg: "h-14 w-14 text-base" }[size];
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-lg border border-line bg-surface-muted font-semibold text-slate-700 ${sizes}`} aria-hidden>
      {initials(name)}
    </div>
  );
}

export function EmptyState({ title, description, href, cta }: { title: string; description: string; href?: string; cta?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-12 text-center">
      <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-surface-sunken text-slate-500"><Icon name="inbox" className="h-5 w-5" /></span>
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

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="h-full rounded-2xl bg-surface p-5 shadow-card ring-1 ring-line/70 sm:p-6">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">{value}</p>
      {hint ? <p className="mt-2 text-xs leading-5 text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** Wraps one input or select and draws an icon inside its left edge. The control needs the `pl-11` class. */
export function WithIcon({ icon, children }: { icon: keyof typeof iconPaths; children: React.ReactNode }) {
  return (
    <span className="relative block">
      <Icon name={icon} className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
      {children}
    </span>
  );
}
