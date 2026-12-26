import type { Metadata } from "next";
import Link from "next/link";
import { unsubscribeSavedSearchAction } from "@/app/actions/saved";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";
import { getSavedSearchUnsubscribeState } from "@/lib/services/saved-searches";

export const metadata: Metadata = { title: "Stop saved-search emails", robots: { index: false } };

/** Opened from a saved-search email. Reading the page changes nothing; the button turns the emails off. */
export default async function UnsubscribeSavedSearchPage(props: PageProps<"/saved-searches/unsubscribe">) {
  const raw = (await props.searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const state = token ? await getSavedSearchUnsubscribeState(token) : null;
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16 sm:px-8">
      <Card className="sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{APP_NAME}</p>
        {!state ? (
          <>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">This link is not valid</h1>
            <p className="mt-3 leading-7 text-slate-700">The saved search may have been deleted. Sign in to manage your saved searches.</p>
          </>
        ) : state.emailEnabled ? (
          <>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">Stop emails for “{state.name}”?</h1>
            <p className="mt-3 leading-7 text-slate-700">You will no longer get emails about new workers matching this search. The search stays saved and matches still appear in your notifications inside {APP_NAME}.</p>
            <ActionForm action={unsubscribeSavedSearchAction} className="mt-6">
              <input type="hidden" name="token" value={token} />
              <SubmitButton className="w-full">Stop these emails</SubmitButton>
            </ActionForm>
          </>
        ) : (
          <>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">Emails are already off</h1>
            <p className="mt-3 leading-7 text-slate-700">You are not getting emails for “{state.name}”.</p>
          </>
        )}
        <Link href="/saved-searches" className="mt-6 inline-flex text-sm font-semibold text-brand hover:underline">Manage saved searches →</Link>
      </Card>
    </main>
  );
}
