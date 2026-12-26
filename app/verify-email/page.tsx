import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmailCode, resendVerificationEmail } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { VERIFY_CODE_MINUTES } from "@/lib/services/recovery";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" };

/**
 * Where a new member types the six-digit code that was emailed to them. The code is tied
 * to the signed-in account, so it must be entered while logged in.
 */
export default async function VerifyEmailPage() {
  const user = await getCurrentUser();

  return (
    <AuthShell audience={user?.userType === "CANDIDATE" ? "worker" : "employer"}>
      {!user ? (
        <AuthCard title="Confirm your email" subtitle="Log in first, then enter the code we emailed you.">
          <Link href="/login?next=/verify-email" className={`${buttonClass.primary} mt-7 w-full`}>Log in</Link>
        </AuthCard>
      ) : user.emailVerifiedAt ? (
        <AuthCard title="Email confirmed" subtitle="Your account is fully active.">
          <Notice tone="success" className="mt-6">Thank you. Your email address is confirmed.</Notice>
          <Link href={user.userType === "ADMIN" ? "/admin" : "/profile?welcome=1"} className={`${buttonClass.primary} mt-6 w-full`}>Continue</Link>
        </AuthCard>
      ) : (
        <AuthCard title="Enter your code" subtitle={`We emailed a 6-digit code to ${user.email}.`}>
          <ActionForm action={confirmEmailCode} className="mt-7 space-y-5">
            <Field label="Confirmation code" hint={`The code works for ${VERIFY_CODE_MINUTES} minutes. Check your spam folder if you cannot find the email.`}>
              <input
                name="code"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                placeholder="000000"
                autoFocus
                className={`${inputClass} text-center text-2xl font-semibold tracking-[0.4em] tabular-nums`}
              />
            </Field>
            <SubmitButton className="min-h-13 w-full text-base" pendingLabel="Checking…">Confirm email</SubmitButton>
          </ActionForm>
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="text-sm text-slate-600">Did not get it?</p>
            <ActionForm action={resendVerificationEmail} className="mt-2">
              <SubmitButton variant="secondary" pendingLabel="Sending…">Send a new code</SubmitButton>
            </ActionForm>
          </div>
          <p className="mt-5 text-center text-sm"><Link href="/dashboard" className="font-semibold text-slate-600 hover:text-slate-900">Do this later</Link></p>
        </AuthCard>
      )}
    </AuthShell>
  );
}
