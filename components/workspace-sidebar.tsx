"use client";

import type { UserType } from "@prisma/client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SidebarPlan } from "@/lib/nav-badges";
import { activeHref, groupNavigation, navigationFor, withBadges, type NavBadges } from "@/lib/navigation";

const iconPaths: Record<string, React.ReactNode> = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  jobs: <><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2" /></>,
  plus: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  applications: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h4" /></>,
  portfolio: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L8 19" /></>,
  verified: <><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></>,
  report: <><path d="M5 21V4" /><path d="M5 4h11l-1.5 4L16 12H5" /></>,
  saved: <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  alerts: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  candidates: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.6v1" /></>,
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-1a7 7 0 0 1 14 0v1" /></>,
  plans: <><path d="M4 5h16v14H4zM8 9h8M8 13h5" /><path d="m17 16 1.5 1.5L21 15" /></>,
  billing: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
};

/** The count beside a navigation item. Screen readers get the full sentence. */
export function NavBadge({ count }: { count: number }) {
  return (
    <span data-nav-badge={count} className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold leading-4 text-white">
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{count} waiting</span>
    </span>
  );
}

export function WorkspaceSidebar({ userType, badges = {}, plan = null }: { userType: UserType; badges?: NavBadges; plan?: SidebarPlan | null }) {
  const pathname = usePathname();
  const items = withBadges(navigationFor(userType), badges);
  const current = activeHref(items, pathname);

  return (
    <aside className="hidden w-[248px] shrink-0 border-r border-line bg-surface lg:block print:hidden">
      <div className="sticky top-[73px] flex h-[calc(100vh-73px)] flex-col py-5 pl-3">
        <nav aria-label="Workspace navigation" className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-3">
          {groupNavigation(items).map((section, index) => (
            <div key={section.title ?? index}>
              {section.title ? <p className="mb-1.5 px-3 text-xs font-medium text-slate-500">{section.title}</p> : null}
              <ul className="space-y-1">
                {section.items.map((item) => {
                  const active = current === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`relative flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition ${
                          active ? "bg-brand-soft font-semibold text-brand after:absolute after:inset-y-2.5 after:right-1.5 after:w-[3px] after:rounded-full after:bg-brand" : "text-slate-700 hover:bg-brand-subtle hover:text-brand"
                        }`}
                      >
                                                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`h-[19px] w-[19px] shrink-0 ${active ? "text-brand" : "text-slate-500"}`}>
                          {iconPaths[item.icon]}
                        </svg>
                        <span className="min-w-0 flex-1">{item.label}</span>
                        {item.badge ? <NavBadge count={item.badge} /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {plan ? (
          <div className="mr-3 mt-4 rounded-2xl border border-brand-soft-strong bg-brand-subtle p-4">
            <p className="text-sm font-semibold text-slate-950">{plan.title}</p>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{plan.detail}</p>
            <Link href={plan.href} className={`mt-3 flex min-h-9 items-center justify-center rounded-lg px-3 text-[13px] font-semibold ${plan.active ? "bg-brand-deep text-white hover:bg-brand-strong" : "bg-brand text-white hover:bg-brand-strong"}`}>{plan.cta}</Link>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
