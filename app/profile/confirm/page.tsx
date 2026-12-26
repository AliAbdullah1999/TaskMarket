import type { Metadata } from "next";
import Link from "next/link";
import { confirmProfileFromEmail } from "@/app/actions/worker";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";
import { getConfirmTokenState } from "@/lib/services/freshness";

export const metadata: Metadata = { title: "Confirm your profile", robots: { index: false } };

/**
 * Opened from the reminder email. Reading the page changes nothing (mail scanners open
 * links); the worker confirms with the button.
 */
export default async function ConfirmProfilePage(props: PageProps<"/profile/confirm">) {
  const raw = (await props.searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const state = token ? await getConfirmTokenState(token) : null;
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-16 sm:px-8">
      <Card className="sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{APP_NAME}</p>
        {state ? (
          <>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">Is your profile still correct?</h1>
            <p className="mt-3 leading-7 text-slate-700">Your profile{state.headline ? <> as <strong>{state.headline}</strong></> : null} has not been confirmed for a while. If your skills, city and availability are still right, confirm with one tap and employers will keep seeing you first.</p>
            <ActionForm action={confirmProfileFromEmail} className="mt-6">
              <input type="hidden" name="token" value={token} />
              <SubmitButton className="w-full">Yes, my profile is still correct</SubmitButton>
            </ActionForm>
            <p className="mt-4 text-sm text-slate-600">Something changed? <Link href="/login" className="font-semibold text-brand hover:underline">Sign in and update your profile</Link>.</p>
          </>
        ) : (
          <>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">This link is no longer valid</h1>
            <p className="mt-3 leading-7 text-slate-700">It has already been used, or your profile was confirmed another way. You can check your profile at any time by signing in.</p>
            <Link href="/login" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-brand px-6 text-sm font-semibold text-white hover:bg-brand-strong">Sign in</Link>
          </>
        )}
      </Card>
    </main>
  );
}
