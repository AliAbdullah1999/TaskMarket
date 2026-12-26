import type { UserType } from "@prisma/client";
import { EMPLOYER_PLAN_ORDER } from "./constants";
import { prisma } from "./db";
import { getActiveMembership } from "./entitlements";
import { formatDate, planLabels } from "./format";
import type { NavBadges } from "./navigation";
import { countUnreadNotifications } from "./services/inbox";
import { countOpenAbuseReports } from "./services/moderation";
import { countPendingUnlockRequests } from "./services/unlocks";
import { countOpenVerifications } from "./services/verification";

/**
 * Counts shown in the navigation. Administrators: contact-unlock payments waiting to be
 * confirmed, verification requests waiting for review and open reports. Members: unread
 * notifications. The badge is decoration, so a failure here is logged and the page
 * renders without it.
 */
export async function getNavBadges(user: { id: string; userType: UserType } | null): Promise<NavBadges> {
  if (!user) return {};
  try {
    const badges: NavBadges = {};
    if (user.userType === "ADMIN") {
      const [unlocks, verifications, reports] = await Promise.all([countPendingUnlockRequests(), countOpenVerifications(), countOpenAbuseReports()]);
      if (unlocks) badges["/admin/unlocks"] = unlocks;
      if (verifications) badges["/admin/verifications"] = verifications;
      if (reports) badges["/admin/account-reports"] = reports;
    } else if (user.userType === "CANDIDATE" || user.userType === "EMPLOYER") {
      const unread = await countUnreadNotifications(user.id);
      if (unread) badges["/notifications"] = unread;
    }
    return badges;
  } catch (error) {
    console.error("[nav] could not load badge counts", error);
    return {};
  }
}

export type SidebarPlan = { title: string; detail: string; href: string; cta: string; active: boolean };

/**
 * The employer's plan, for the card at the foot of the sidebar. Like the badges it is
 * decoration: a failure is logged and the sidebar renders without the card.
 */
export async function getSidebarPlan(user: { id: string; userType: UserType } | null): Promise<SidebarPlan | null> {
  if (!user || user.userType !== "EMPLOYER") return null;
  try {
    const active = await getActiveMembership(prisma, user.id, EMPLOYER_PLAN_ORDER);
    return active
      ? { title: `${planLabels[active.plan]} plan`, detail: active.currentPeriodEnd ? `Ends ${formatDate(active.currentPeriodEnd)}` : "Active", href: "/pricing", cta: "Manage plan", active: true }
      : { title: "No active plan", detail: "A plan opens the worker search.", href: "/pricing", cta: "Choose a plan", active: false };
  } catch (error) {
    console.error("[nav] could not load the plan card", error);
    return null;
  }
}
