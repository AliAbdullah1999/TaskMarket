import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { SignupForm } from "@/components/signup-form";
import { getCurrentUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/constants";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignupPage(props: PageProps<"/signup">) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { role } = await props.searchParams;
  const defaultRole = role === "EMPLOYER" ? "EMPLOYER" : "CANDIDATE";

  return (
    <AuthShell wide>
      <AuthCard title="Create your account" subtitle={`Join ${APP_NAME} and take the next step.`}>
        <SignupForm appName={APP_NAME} defaultRole={defaultRole} />
        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link>
        </p>
      </AuthCard>
    </AuthShell>
  );
}
