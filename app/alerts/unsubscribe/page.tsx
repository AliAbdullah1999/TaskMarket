import type { Metadata } from "next";
import Link from "next/link";
import { unsubscribeAlerts } from "@/app/actions/alerts";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Notice, buttonClass } from "@/components/ui";
import { getAlertUnsubscribeState } from "@/lib/services/alerts";

export const metadata: Metadata = { title: "Stop job alert emails", robots: { index: false }, referrer: "no-referrer" };

/**
 * Landing page for the "stop all job alert emails" link. Opening the link only shows a
 * button, because mail scanners and link previews open every link in a message; pressing
 * the button removes the alerts. It works without signing in.
 */
export default async function AlertUnsubscribePage(props: PageProps<"/alerts/unsubscribe">) {
  const { token, done } = await props.searchParams;
  const value = typeof token === "string" ? token : "";
  const count = done ? null : await getAlertUnsubscribeState(value);
  const home = <Link href="/jobs" className={`${buttonClass.secondary} mt-6`}>Browse jobs</Link>;

  return (
    <main className="mx-auto max-w-md px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Job alerts</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-950">{done ? "Alerts stopped" : "Stop job alert emails"}</h1>
      {done ? (
        <>
          <Notice tone="success" className="mt-6">Your job alerts were removed. You will not receive any more alert emails. You can create new alerts at any time from your account.</Notice>
          {home}
        </>
      ) : count === null ? (
        <>
          <Notice tone="warning" className="mt-6">This link is not valid. Sign in and remove your alerts from the Job alerts page.</Notice>
          <Link href="/login?next=/alerts" className={`${buttonClass.primary} mt-6`}>Log in</Link>
        </>
      ) : count === 0 ? (
        <>
          <Notice className="mt-6">You have no job alerts, so no alert emails are being sent.</Notice>
          {home}
        </>
      ) : (
        <>
          <p className="mt-3 leading-7 text-slate-600">
            Press the button to remove your {count === 1 ? "job alert" : `${count} job alerts`} and stop these emails. Emails about your account and applications are not affected.
          </p>
          <ActionForm action={unsubscribeAlerts} className="mt-6">
            <input type="hidden" name="token" value={value} />
            <SubmitButton pendingLabel="Stopping…">Stop job alert emails</SubmitButton>
          </ActionForm>
        </>
      )}
    </main>
  );
}
