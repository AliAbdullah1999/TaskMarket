import { APP_NAME } from "@/lib/constants";

/**
 * The brand symbol: two linked rings, one for each side of a hiring, on the deep navy.
 * Master files are in public/brand; this inline copy saves a request and follows the tokens.
 */
export function LogoMark({ className = "h-8 w-8", tone = "brand" }: { className?: string; tone?: "brand" | "white" }) {
  const [box, first, second] = tone === "white" ? ["#ffffff", "var(--color-brand-deep)", "var(--color-brand)"] : ["var(--color-brand-deep)", "#ffffff", "var(--color-accent)"];
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={`shrink-0 ${className}`}>
      <rect width="32" height="32" rx="6" fill={box} />
      <circle cx="13" cy="13" r="5.5" fill="none" stroke={first} strokeWidth="3" />
      <circle cx="19" cy="19" r="5.5" fill="none" stroke={second} strokeWidth="3" />
    </svg>
  );
}

/**
 * The wordmark, with the symbol beside it unless `mark` is false. The site header and footer show
 * the name alone. The name comes from NEXT_PUBLIC_APP_NAME.
 */
export function Logo({ tone = "brand", mark = true, className = "" }: { tone?: "brand" | "white"; mark?: boolean; className?: string }) {
  const colour = tone === "white" ? "text-white" : "text-slate-950";
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {mark ? <LogoMark tone={tone} /> : null}
      <span className={mark ? `text-[17px] font-semibold tracking-[-0.01em] ${colour}` : `text-xl font-bold tracking-[-0.02em] ${colour}`}>{APP_NAME}</span>
    </span>
  );
}
