import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db";
import { fail } from "../errors";
import type { Actor } from "./jobs";

/**
 * In-app notifications. Each one belongs to exactly one member; every read and write
 * here is keyed on the signed-in member's own id.
 */
export const NOTIFICATION_KINDS = ["SAVED_SEARCH", "VERIFICATION", "RECONFIRM", "REPORT"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

type Db = PrismaClient | Prisma.TransactionClient;

export function createNotification(db: Db, input: { userId: string; kind: NotificationKind; title: string; body: string; href?: string | null }) {
  return db.notification.create({
    data: { userId: input.userId, kind: input.kind, title: input.title.slice(0, 160), body: input.body.slice(0, 1000), href: input.href ?? null },
    select: { id: true },
  });
}

export async function listNotifications(actor: Actor | null, take = 50) {
  if (!actor) return [];
  return prisma.notification.findMany({
    where: { userId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take,
    select: { id: true, kind: true, title: true, body: true, href: true, readAt: true, createdAt: true },
  });
}

export function countUnreadNotifications(userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export async function markNotificationRead(actor: Actor | null, notificationId: string, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const updated = await prisma.notification.updateMany({ where: { id: notificationId, userId: actor.id, readAt: null }, data: { readAt: now } });
  return updated.count;
}

export async function markAllNotificationsRead(actor: Actor | null, now = new Date()) {
  if (!actor) fail("Please log in to continue.");
  const updated = await prisma.notification.updateMany({ where: { userId: actor.id, readAt: null }, data: { readAt: now } });
  return updated.count;
}

/** Read notifications older than this are removed by the daily maintenance run. */
export const NOTIFICATION_KEEP_DAYS = 90;

export async function purgeOldNotifications(now = new Date()) {
  const cutoff = new Date(now.getTime() - NOTIFICATION_KEEP_DAYS * 86_400_000);
  const removed = await prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: cutoff } } });
  return removed.count;
}
