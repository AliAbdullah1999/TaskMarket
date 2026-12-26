import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { SignupForm } from "@/components/signup-form";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Register as a worker" };

export default async function WorkerSignupPage() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <AuthShell wide audience="worker">
      <AuthCard title="Register as a worker" subtitle="Create a free profile and let employers find you.">
        <SignupForm role="CANDIDATE" />
        <p className="mt-8 border-t border-line pt-6 text-sm text-slate-600">
          Hiring instead?{" "}
          <Link href="/signup/employer" className="font-semibold text-brand hover:underline">Create an employer account</Link>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link>
        </p>
      </AuthCard>
    </AuthShell>
  );
}
