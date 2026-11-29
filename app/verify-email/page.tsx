import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmail } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Notice, buttonClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { getEmailVerificationLinkState } from "@/lib/services/recovery";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" };

/**
 * Landing page for the link in the confirmation email. Opening the link only shows a
 * button; pressing it confirms the address. Mail scanners and link previews open every
 * link in a message, so a link that confirmed on its own would let someone confirm an
 * address they do not control.
 */
export default async function VerifyEmailPage(props: PageProps<"/verify-email">) {
  const { token } = await props.searchParams;
  const value = typeof token === "string" ? token : "";
  const [state, user] = await Promise.all([getEmailVerificationLinkState(value), getCurrentUser()]);
  const next = <Link href={user ? "/dashboard" : "/login"} className={`${buttonClass.primary} mt-6`}>{user ? "Go to your dashboard" : "Log in"}</Link>;

  return (
    <main className="mx-auto max-w-md px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Your account</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-950">
        {state === "done" ? "Email confirmed" : state === "ready" ? "Confirm your email" : "Link not valid"}
      </h1>
      {state === "done" ? (
        <>
          <Notice tone="success" className="mt-6">Thank you. Your email address is confirmed and your account is fully active.</Notice>
          {next}
        </>
      ) : state === "ready" ? (
        <>
          <p className="mt-3 leading-7 text-slate-600">Press the button to confirm that this email address is yours. If you did not create an account, close this page and nothing will change.</p>
          <ActionForm action={confirmEmail} className="mt-6">
            <input type="hidden" name="token" value={value} />
            <SubmitButton pendingLabel="Confirming…">Confirm my email</SubmitButton>
          </ActionForm>
        </>
      ) : (
        <>
          <Notice tone="warning" className="mt-6">
            This confirmation link is invalid or has expired. Log in and use &quot;Resend email&quot; at the top of the page to get a new one.
          </Notice>
          {next}
        </>
      )}
    </main>
  );
}
