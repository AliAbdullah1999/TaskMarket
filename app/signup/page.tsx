import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard, AuthShell } from "@/components/auth-shell";
import { Icon } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/constants";

export const metadata: Metadata = { title: "Create an account" };

const choices = [
  { href: "/signup/worker", icon: "user", title: "I am a worker", body: "Create a free profile so employers can find you for your skills." },
  { href: "/signup/employer", icon: "briefcase", title: "I am an employer", body: "Search worker profiles and unlock the contact you choose." },
] as const;

/** Workers and employers register on their own pages; this page only sends people to the right one. */
export default async function SignupPage(props: PageProps<"/signup">) {
  if (await getCurrentUser()) redirect("/dashboard");
  // Older links carried the account type as ?role=.
  const { role } = await props.searchParams;
  if (role === "EMPLOYER") redirect("/signup/employer");
  if (role === "CANDIDATE") redirect("/signup/worker");

  return (
    <AuthShell>
      <AuthCard title="Create your account" subtitle={`How will you use ${APP_NAME}?`}>
        <div className="mt-7 grid gap-3">
          {choices.map((choice) => (
            <Link
              key={choice.href}
              href={choice.href}
              className="group flex items-center gap-3.5 rounded-xl bg-surface-muted p-5 text-slate-950 ring-1 ring-line transition hover:bg-brand-soft hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand group-hover:bg-brand group-hover:text-white"><Icon name={choice.icon} className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{choice.title}</span>
                <span className="mt-1 block text-sm leading-5 text-slate-600">{choice.body}</span>
              </span>
              <Icon name="arrow-right" className="h-5 w-5 shrink-0 text-slate-400 group-hover:text-brand" />
            </Link>
          ))}
        </div>
        <p className="mt-8 border-t border-line pt-6 text-sm text-slate-600">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link>
        </p>
      </AuthCard>
    </AuthShell>
  );
}
