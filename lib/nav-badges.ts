import type { UserType } from "@prisma/client";
import type { NavBadges } from "./navigation";
import { countPendingUnlockRequests } from "./services/unlocks";

/**
 * Counts shown in the navigation: for administrators, contact-unlock payments waiting to
 * be confirmed. The badge is decoration, so a failure here is logged and the page renders
 * without it.
 */
export async function getNavBadges(user: { id: string; userType: UserType } | null): Promise<NavBadges> {
  if (user?.userType !== "ADMIN") return {};
  try {
    const waiting = await countPendingUnlockRequests();
    return waiting ? { "/admin/unlocks": waiting } : {};
  } catch (error) {
    console.error("[nav] could not load badge counts", error);
    return {};
  }
}
