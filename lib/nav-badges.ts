import type { UserType } from "@prisma/client";
import type { NavBadges } from "./navigation";
import { countUnreadMessages } from "./services/messages";
import { countOpenMessageReports } from "./services/moderation";

/**
 * Counts shown in the navigation: unread messages for candidates and employers, open
 * message reports for administrators. The badge is decoration, so a failure here is
 * logged and the page renders without it.
 */
export async function getNavBadges(user: { id: string; userType: UserType } | null): Promise<NavBadges> {
  if (!user) return {};
  try {
    if (user.userType === "CANDIDATE" || user.userType === "EMPLOYER") {
      const unread = await countUnreadMessages(user);
      return unread ? { "/applications": unread } : {};
    }
    if (user.userType === "ADMIN") {
      const open = await countOpenMessageReports();
      return open ? { "/admin/reports": open } : {};
    }
  } catch (error) {
    console.error("[nav] could not load badge counts", error);
  }
  return {};
}
