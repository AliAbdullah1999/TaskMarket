import type { UserType } from "@prisma/client";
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
