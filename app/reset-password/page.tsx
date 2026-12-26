import type { Metadata } from "next";
import Link from "next/link";
import { resetPassword } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { Field, Notice, buttonClass } from "@/components/ui";
import { isPasswordResetTokenValid } from "@/lib/services/recovery";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const { token } = await props.searchParams;
  const value = typeof token === "string" ? token : "";
  const valid = await isPasswordResetTokenValid(value);

  return (
    <main className="mx-auto max-w-md px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Account help</p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Choose a new password</h1>
      {valid ? (
        <>
          <p className="mt-3 leading-7 text-slate-600">After you save it, you will be signed out on every device and can log in with the new password.</p>
          <ActionForm action={resetPassword} className="mt-8 space-y-5 rounded-2xl bg-surface p-7 shadow-raised ring-1 ring-line/70 sm:p-9">
            <input type="hidden" name="token" value={value} />
            <Field label="New password" hint="8+ characters with a letter and a number">
              <PasswordInput name="newPassword" autoComplete="new-password" meter />
            </Field>
            <Field label="Confirm new password">
              <PasswordInput name="confirmPassword" autoComplete="new-password" confirmOf="newPassword" />
            </Field>
            <SubmitButton className="w-full" pendingLabel="Saving…">Save new password</SubmitButton>
          </ActionForm>
        </>
      ) : (
        <>
          <Notice tone="warning" title="This link is invalid or has expired" className="mt-6">
            Reset links work for 1 hour and can be used once. Request a new one to continue.
          </Notice>
          <Link href="/forgot-password" className={`${buttonClass.primary} mt-6`}>Request a new link</Link>
        </>
      )}
    </main>
  );
}
