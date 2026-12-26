import type { Metadata } from "next";
import Link from "next/link";
import { readAllNotifications, readNotification } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { listNotifications } from "@/lib/services/inbox";

export const metadata: Metadata = { title: "Notifications" };

const kindLabels: Record<string, string> = { SAVED_SEARCH: "Saved search", VERIFICATION: "Verification", RECONFIRM: "Profile", REPORT: "Report" };

export default async function NotificationsPage() {
  const user = await requireUser(["CANDIDATE", "EMPLOYER"]);
  const items = await listNotifications(user);
  const unread = items.filter((item) => !item.readAt).length;
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader
        eyebrow="Notifications"
        title="What needs your attention"
        description={user.userType === "EMPLOYER" ? "New matches for your saved searches and updates about your verification and reports." : "Updates about your verification, your profile and your reports."}
        action={unread ? <ActionForm action={readAllNotifications}><SubmitButton variant="secondary" className="min-h-10 px-4">Mark all as read</SubmitButton></ActionForm> : undefined}
      />
      {items.length ? (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className={`rounded-2xl border p-5 ${item.readAt ? "border-line bg-surface" : "border-brand/40 bg-brand-soft"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone={item.readAt ? "slate" : "green"}>{kindLabels[item.kind] ?? "Update"}{item.readAt ? "" : " · new"}</Badge>
                <span className="text-xs text-slate-500">{formatDate(item.createdAt, true)}</span>
              </div>
              <h2 className="mt-2 text-base font-semibold text-slate-950">{item.title}</h2>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{item.body}</p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {item.href?.startsWith("/") ? <Link href={item.href} className="text-sm font-semibold text-brand hover:underline">Open →</Link> : null}
                {!item.readAt ? (
                  <ActionForm action={readNotification}>
                    <input type="hidden" name="notificationId" value={item.id} />
                    <button type="submit" className="text-sm font-semibold text-slate-600 hover:underline">Mark as read</button>
                  </ActionForm>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No notifications yet" description={user.userType === "EMPLOYER" ? "Save a search on the Find workers page and new matching workers will appear here." : "When our team reviews a verification or a report, you will see it here."} />}
    </main>
  );
}
