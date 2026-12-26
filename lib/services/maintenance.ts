import { RENEWAL_WINDOW_DAYS } from "../constants";
import { prisma } from "../db";
import { expireLapsedMemberships } from "../entitlements";
import { notifyRenewalDue } from "../notifications";
import { purgeExpiredRateLimits } from "../rate-limit";
import { addDays } from "../time";
import { expireAvailability } from "./availability";
import { sendReconfirmReminders } from "./freshness";
import { purgeOldNotifications } from "./inbox";
import { sendSavedSearchDigests } from "./saved-searches";
import { expireVerifications, purgeVerificationDocuments } from "./verification";
import { reconcilePayments } from "./payments";
import { purgeExpiredTokens } from "./recovery";

/**
 * Housekeeping run once a day by /api/cron/daily. Every step is safe to repeat and
 * none of them grants or removes access: entitlements are always checked by date.
 */
export async function runDailyMaintenance(now = new Date()) {
  const expiredMemberships = await expireLapsedMemberships(prisma, now);
  await purgeExpiredRateLimits(now);
  const purgedTokens = await purgeExpiredTokens(now);

  // Remind members once, when their renewal window opens, unless a renewal is already requested or approved.
  const due = await prisma.subscription.findMany({
    where: {
      status: "ACTIVE",
      renewalReminderSentAt: null,
      currentPeriodEnd: { gt: now, lte: addDays(now, RENEWAL_WINDOW_DAYS) },
      user: { status: "ACTIVE" },
    },
    select: { id: true, userId: true, plan: true, currentPeriodEnd: true },
    take: 500,
  });
  let renewalReminders = 0;
  for (const subscription of due) {
    const followUp = await prisma.subscription.findFirst({
      where: {
        userId: subscription.userId,
        plan: subscription.plan,
        id: { not: subscription.id },
        OR: [{ status: "REQUESTED" }, { status: "ACTIVE", currentPeriodEnd: { gt: subscription.currentPeriodEnd! } }],
      },
      select: { id: true },
    });
    // Claim the reminder first so two overlapping runs cannot both send it.
    const claimed = await prisma.subscription.updateMany({
      where: { id: subscription.id, renewalReminderSentAt: null },
      data: { renewalReminderSentAt: now },
    });
    if (!claimed.count || followUp) continue;
    await notifyRenewalDue(subscription.id);
    renewalReminders += 1;
  }
  const { confirmedPayments } = await reconcilePayments(now);
  // Worker discovery: stated availability and verifications lapse by date (reads already go
  // by date, this only tidies the stored value), identity documents are deleted once their
  // retention period is over, workers are asked to confirm old profiles, and employers get
  // their saved-search digests. One failing step must not stop the others.
  const step = async <T,>(name: string, run: () => Promise<T>, fallback: T) => {
    try {
      return await run();
    } catch (error) {
      console.error(`[maintenance] ${name} failed`, error);
      return fallback;
    }
  };
  const expiredAvailability = await step("availability", () => expireAvailability(now), { expired: 0, started: 0 });
  const expiredVerifications = await step("verification expiry", () => expireVerifications(now), 0);
  const purgedVerificationFiles = await step("verification retention", () => purgeVerificationDocuments(now), 0);
  const reconfirmReminders = await step("reconfirm reminders", () => sendReconfirmReminders(now), 0);
  const savedSearchNotices = await step("saved searches", () => sendSavedSearchDigests(now), 0);
  const purgedNotifications = await step("notifications", () => purgeOldNotifications(now), 0);
  // Workers receive no job-board emails: job alerts, application and interview emails are no
  // longer sent. The one reminder they get asks them to confirm an old profile (WORKER_REMINDER_EMAILS=off stops it).
  return {
    expiredMemberships, purgedTokens, renewalReminders, confirmedPayments,
    expiredAvailability, expiredVerifications, purgedVerificationFiles, reconfirmReminders, savedSearchNotices, purgedNotifications,
  };
}
