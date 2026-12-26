import type { UserType } from "@prisma/client";

export type NavItem = { href: string; label: string; icon: string; /** A count shown beside the label, e.g. unread messages. */ badge?: number; /** Heading this item sits under in the workspace navigation. */ group?: string };

/** Counts for the navigation, keyed by href. Loaded once per page in the root layout. */
export type NavBadges = Record<string, number>;

export function withBadges(items: NavItem[], badges: NavBadges): NavItem[] {
  return items.map((item) => (badges[item.href] ? { ...item, badge: badges[item.href] } : item));
}

/** One navigation definition shared by the header (mobile/tablet) and the workspace sidebar (desktop). */
const NAVIGATION: Record<"CANDIDATE" | "EMPLOYER" | "ADMIN" | "LEGACY" | "GUEST", NavItem[]> = {
  CANDIDATE: [
    { href: "/dashboard", label: "Overview", icon: "overview", group: "My workspace" },
    { href: "/profile", label: "My profile", icon: "profile", group: "My workspace" },
    { href: "/portfolio", label: "Portfolio", icon: "portfolio", group: "My workspace" },
    { href: "/verification", label: "Verification", icon: "verified", group: "My workspace" },
    { href: "/notifications", label: "Notifications", icon: "alerts", group: "My workspace" },
    { href: "/reports", label: "Report a problem", icon: "report", group: "Account" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  EMPLOYER: [
    { href: "/dashboard", label: "Overview", icon: "overview", group: "Hiring" },
    { href: "/candidates", label: "Find workers", icon: "candidates", group: "Hiring" },
    { href: "/saved", label: "Saved workers", icon: "saved", group: "Hiring" },
    { href: "/saved-searches", label: "Saved searches", icon: "search", group: "Hiring" },
    { href: "/contacts", label: "Unlocked contacts", icon: "applications", group: "Hiring" },
    { href: "/notifications", label: "Notifications", icon: "alerts", group: "Hiring" },
    { href: "/verification", label: "Verification", icon: "verified", group: "Account" },
    { href: "/pricing", label: "Plan", icon: "plans", group: "Account" },
    { href: "/billing", label: "Billing", icon: "billing", group: "Account" },
    { href: "/reports", label: "Report a problem", icon: "report", group: "Account" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  ADMIN: [
    { href: "/admin", label: "Overview", icon: "overview", group: "Administration" },
    { href: "/admin/memberships", label: "Memberships", icon: "plans", group: "Administration" },
    { href: "/admin/unlocks", label: "Contact unlocks", icon: "applications", group: "Administration" },
    { href: "/admin/verifications", label: "Verifications", icon: "verified", group: "Administration" },
    { href: "/admin/account-reports", label: "Reports", icon: "report", group: "Administration" },
    { href: "/admin/accounts", label: "Accounts", icon: "candidates", group: "Administration" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  LEGACY: [{ href: "/dashboard", label: "Account update", icon: "overview" }],
  GUEST: [
    { href: "/how-it-works", label: "How it works", icon: "overview" },
    { href: "/employers", label: "For employers", icon: "candidates" },
    { href: "/workers", label: "For workers", icon: "profile" },
    { href: "/about", label: "About", icon: "overview" },
    { href: "/pricing", label: "Pricing", icon: "plans" },
  ],
};

export function navigationFor(userType: UserType | null) {
  if (!userType) return NAVIGATION.GUEST;
  if (userType === "CANDIDATE" || userType === "EMPLOYER" || userType === "ADMIN") return NAVIGATION[userType];
  return NAVIGATION.LEGACY;
}

/** The most specific nav item matching the current path is the active one. */
export function activeHref(items: NavItem[], pathname: string) {
  let best: string | null = null;
  for (const item of items) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.length) best = item.href;
    }
  }
  return best;
}

/** Consecutive items with the same group, in order. Items without a group form one unnamed section. */
export function groupNavigation(items: NavItem[]) {
  const sections: { title: string | null; items: NavItem[] }[] = [];
  for (const item of items) {
    const title = item.group ?? null;
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.items.push(item);
    else sections.push({ title, items: [item] });
  }
  return sections;
}
