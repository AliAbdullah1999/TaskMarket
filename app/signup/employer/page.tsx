import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { SignupForm } from "@/components/signup-form";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Create an employer account" };

export default async function EmployerSignupPage() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <AuthShell wide>
      <AuthCard title="Create an employer account" subtitle="Search worker profiles and contact the person you choose.">
        <SignupForm role="EMPLOYER" />
        <p className="mt-8 border-t border-line pt-6 text-sm text-slate-600">
          Looking for work?{" "}
          <Link href="/signup/worker" className="font-semibold text-brand hover:underline">Register as a worker</Link>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link>
        </p>
      </AuthCard>
    </AuthShell>
  );
}
