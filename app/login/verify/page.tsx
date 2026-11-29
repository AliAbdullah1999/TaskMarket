import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { verifySignInCode } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, inputClass } from "@/components/ui";
import { getCurrentUser, readPendingSignIn } from "@/lib/auth";

export const metadata: Metadata = { title: "Enter your sign-in code", robots: { index: false } };

/** Second step of sign-in. Reached only after a correct password on an account with two-step sign-in. */
export default async function VerifySignInPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  if (!(await readPendingSignIn())) redirect("/login");

  return (
    <main className="mx-auto max-w-md px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Two-step sign-in</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-950">Enter your code</h1>
      <p className="mt-3 leading-7 text-slate-600">Open your authenticator app and enter the 6-digit code for this account.</p>

      <ActionForm action={verifySignInCode} className="mt-8 space-y-5 rounded-[26px] border border-[#e7eae5] bg-white p-6 shadow-[0_16px_48px_rgba(23,35,31,0.07)] sm:p-8">
        <Field label="Code" hint="Lost your phone? Enter one of your recovery codes instead.">
          <input name="code" required autoFocus maxLength={40} autoComplete="one-time-code" className={`${inputClass} font-mono tracking-widest`} />
        </Field>
        <SubmitButton className="w-full" pendingLabel="Checking…">Verify and log in</SubmitButton>
      </ActionForm>

      <p className="mt-7 text-center text-sm text-slate-600">
        <Link href="/login" className="font-semibold text-emerald-700">Back to log in</Link>
      </p>
    </main>
  );
}
