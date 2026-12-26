import type { Metadata } from "next";
import Link from "next/link";
import { readAllNotifications, readNotification } from "@/app/actions/reports";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, EmptyState, Icon, PageHeader, linkClass } from "@/components/ui";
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
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader
        eyebrow="Notifications"
        title="What needs your attention"
        description={user.userType === "EMPLOYER" ? "New matches for your saved searches and updates about your verification and reports." : "Updates about your verification, your profile and your reports."}
        action={unread ? <ActionForm action={readAllNotifications}><SubmitButton variant="secondary" className="min-h-10 px-4">Mark all as read</SubmitButton></ActionForm> : undefined}
      />
      {items.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((item) => (
            <li key={item.id} className={`flex gap-3.5 px-5 py-4 sm:px-6 ${item.readAt ? "" : "bg-brand-soft"}`}>
              <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${item.readAt ? "bg-slate-300" : "bg-brand"}`} />
              <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone={item.readAt ? "slate" : "blue"}>{kindLabels[item.kind] ?? "Update"}{item.readAt ? "" : " · new"}</Badge>
                <time dateTime={item.createdAt.toISOString()} className="text-[13px] tabular-nums text-slate-500">{formatDate(item.createdAt, true)}</time>
              </div>
              <h2 className="mt-2 text-[15px] font-semibold text-slate-950">{item.title}</h2>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{item.body}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-4">
                {item.href?.startsWith("/") ? <Link href={item.href} className={linkClass}>Open<Icon name="arrow-right" /></Link> : null}
                {!item.readAt ? (
                  <ActionForm action={readNotification}>
                    <input type="hidden" name="notificationId" value={item.id} />
                    <button type="submit" className="text-sm font-semibold text-slate-600 hover:underline">Mark as read</button>
                  </ActionForm>
                ) : null}
              </div>
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No notifications yet" description={user.userType === "EMPLOYER" ? "Save a search on the Find workers page and new matching workers will appear here." : "When our team reviews a verification or a report, you will see it here."} />}
    </main>
  );
}
