import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { SiteNavigation, type AccountSummary } from "@/components/site-navigation";
import { Icon } from "@/components/ui";
import type { CurrentUser } from "@/lib/auth";
import { navigationFor, withBadges, type NavBadges } from "@/lib/navigation";
import { getLinkedAccount, isLinkRole, otherLinkRole } from "@/lib/services/linked-accounts";

const roleLabels: Record<string, string> = { CANDIDATE: "Worker", EMPLOYER: "Employer", ADMIN: "Administrator" };
/** Pages offered in the header's account menu, when the role has them. */
const ACCOUNT_LINKS = ["/profile", "/pricing", "/billing", "/account"];

export async function SiteHeader({ user, badges = {} }: { user: CurrentUser | null; badges?: NavBadges }) {
  const links = withBadges(navigationFor(user?.userType ?? null), badges);
  // A person may hold a worker account and an employer account on one email.
  const linked = user && isLinkRole(user.userType) ? await getLinkedAccount(user).catch(() => null) : null;
  const otherRole = user && isLinkRole(user.userType) ? otherLinkRole(user.userType) : null;
  const account: AccountSummary | null = user
    ? {
        other: !otherRole
          ? null
          : linked
            ? { exists: true, label: `Switch to ${otherRole === "EMPLOYER" ? "employer" : "worker"} account`, detail: linked.employerProfile?.companyName ?? linked.fullName }
            : { exists: false, label: `Add ${otherRole === "EMPLOYER" ? "an employer" : "a worker"} account`, detail: "Same email and password" },
        fullName: user.fullName,
        email: user.email,
        role: roleLabels[user.userType] ?? "Account",
        links: links.filter((link) => ACCOUNT_LINKS.includes(link.href)).map(({ href, label }) => ({ href, label })),
      }
    : null;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-background/90 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-3.5 sm:px-6 md:grid md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-4">
        <Link href={user ? "/dashboard" : "/"} className="group flex items-center gap-3" aria-label={user ? `${APP_NAME} workspace` : `${APP_NAME} home`}>
          <span className="text-lg font-semibold tracking-tight text-brand group-hover:text-brand-strong">{APP_NAME}</span>
        </Link>
        <SiteNavigation
          links={links}
          account={account}
        />
      </div>
    </header>
  );
}

const footerColumns = [
  {
    title: "For employers",
    links: [
      { href: "/employers", label: "Why hire here" },
      { href: "/how-it-works#employers", label: "How hiring works" },
      { href: "/pricing", label: "Pricing and service fees" },
      { href: "/signup/employer", label: "Create an employer account" },
      { href: "/login", label: "Employer log in" },
    ],
  },
  {
    title: "For workers",
    links: [
      { href: "/workers", label: "Why register" },
      { href: "/how-it-works#workers", label: "How workers are contacted" },
      { href: "/signup/worker", label: "Create a worker profile" },
      { href: "/login", label: "Worker log in" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About us" },
      { href: "/faq", label: "FAQ" },
      { href: "/contact", label: "Contact" },
      { href: "/terms", label: "Terms of Service" },
      { href: "/privacy", label: "Privacy Policy" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-ink text-white/70">
      <div className="mx-auto max-w-7xl px-5 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-8 border-b border-white/10 py-16 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Ready to find the right person?</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-white/60">Employers search skilled workers and unlock contact details only for the person they choose. Workers join free.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/signup/employer" className="inline-flex min-h-12 items-center rounded-xl bg-surface px-6 text-sm font-semibold text-ink hover:bg-white">Start hiring</Link>
            <Link href="/signup/worker" className="inline-flex min-h-12 items-center rounded-xl border border-white/30 px-6 text-sm font-semibold text-white hover:bg-white/10">Join as a worker</Link>
          </div>
        </div>

        <div className="grid gap-10 py-12 lg:grid-cols-[1.3fr_repeat(3,1fr)]">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-base font-semibold text-gold ring-1 ring-inset ring-white/15">{APP_NAME.charAt(0)}</span>
              {APP_NAME}
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-6 text-white/60">Helping employers across Pakistan find the right person for the job, by skill.</p>
            <ul className="mt-5 space-y-2 text-sm text-white/60">
              <li className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-gold" /> Free for workers, always</li>
              <li className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-gold" /> Only employers can search worker profiles</li>
              <li className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-gold" /> Contact details stay hidden until an employer unlocks them</li>
            </ul>
          </div>
          {footerColumns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">{column.title}</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link href={link.href} className="text-white/60 transition hover:text-white">{link.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="flex flex-col gap-3 border-t border-white/10 py-6 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {APP_NAME}. All rights reserved.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/terms" className="hover:text-white">Terms of Service</Link>
            <Link href="/privacy" className="hover:text-white">Privacy Policy</Link>
            <Link href="/privacy#cookies" className="hover:text-white">Cookies</Link>
            <Link href="/contact" className="hover:text-white">Contact</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
