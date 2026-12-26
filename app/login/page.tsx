import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { Field, Icon, Notice, WithIcon, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { next, reset } = await props.searchParams;

  return (
    <AuthShell>
      <AuthCard title="Welcome back" subtitle="Log in to your account.">

      {reset === "1" ? <Notice tone="success" className="mt-6">Your password has been changed. Log in with your new password.</Notice> : null}

      <ActionForm action={login} className="mt-7 space-y-5">
        <input type="hidden" name="next" value={typeof next === "string" ? next : ""} />
        <Field label="Email">
          <WithIcon icon="mail"><input name="email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" className={`${inputClass} pl-11`} /></WithIcon>
        </Field>
        <Field label="Password">
          <PasswordInput name="password" autoComplete="current-password" placeholder="Your password" />
        </Field>
        <p className="text-right text-sm">
          <Link href="/forgot-password" className="font-semibold text-brand hover:underline">Forgot your password?</Link>
        </p>
        <SubmitButton className="!min-h-12 w-full text-[15px]" pendingLabel="Logging in…">
          Log in
          <Icon name="arrow-right" className="h-5 w-5" />
        </SubmitButton>
      </ActionForm>

      <p className="mt-8 border-t border-line pt-6 text-sm text-slate-600">
        New here?{" "}
        <Link href="/signup" className="font-semibold text-brand hover:underline">Create an account</Link>
      </p>
      </AuthCard>
    </AuthShell>
  );
}
