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
    { href: "/dashboard", label: "Overview", icon: "overview", group: "Job search" },
    { href: "/jobs", label: "Browse jobs", icon: "jobs", group: "Job search" },
    { href: "/applications", label: "My applications", icon: "applications", group: "Job search" },
    { href: "/alerts", label: "Job alerts", icon: "alerts", group: "Job search" },
    { href: "/profile", label: "My profile", icon: "profile", group: "Account" },
    { href: "/pricing", label: "Membership", icon: "plans", group: "Account" },
    { href: "/billing", label: "Billing", icon: "billing", group: "Account" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  EMPLOYER: [
    { href: "/dashboard", label: "Overview", icon: "overview", group: "Hiring" },
    { href: "/jobs/manage", label: "Manage jobs", icon: "jobs", group: "Hiring" },
    { href: "/jobs/new", label: "Post a job", icon: "plus", group: "Hiring" },
    { href: "/applications", label: "Applications", icon: "applications", group: "Hiring" },
    { href: "/candidates", label: "Search candidates", icon: "candidates", group: "Hiring" },
    { href: "/profile", label: "Company profile", icon: "profile", group: "Account" },
    { href: "/pricing", label: "Membership", icon: "plans", group: "Account" },
    { href: "/billing", label: "Billing", icon: "billing", group: "Account" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  ADMIN: [
    { href: "/admin", label: "Overview", icon: "overview", group: "Administration" },
    { href: "/admin/memberships", label: "Memberships", icon: "plans", group: "Administration" },
    { href: "/admin/accounts", label: "Accounts", icon: "candidates", group: "Administration" },
    { href: "/admin/jobs", label: "Job listings", icon: "jobs", group: "Administration" },
    { href: "/admin/reports", label: "Message reports", icon: "alerts", group: "Administration" },
    { href: "/account", label: "Account settings", icon: "settings", group: "Account" },
  ],
  LEGACY: [{ href: "/dashboard", label: "Account update", icon: "overview" }],
  GUEST: [
    { href: "/jobs", label: "Find jobs", icon: "jobs" },
    { href: "/pricing", label: "Plans", icon: "plans" },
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
