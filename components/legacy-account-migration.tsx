import { transitionLegacyAccount } from "@/app/actions/profiles";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import type { CurrentUser } from "@/lib/auth";

export function LegacyAccountMigration({ user }: { user: CurrentUser }) {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        eyebrow="Account update"
        title={`Welcome back, ${user.fullName.split(" ")[0]}`}
        description="This platform now helps employers find skilled workers. Choose how you want to use your existing account to open your dashboard."
      />
      <Card className="mb-6 border-sky-200 bg-sky-50">
        <h2 className="font-semibold text-sky-950">Your account is preserved</h2>
        <p className="mt-1 text-sm leading-6 text-sky-900">
          This updates your account role and creates a new worker or company profile. Records from the earlier services marketplace have been retired. Worker profiles are shown to employers without contact details; you can hide yours at any time.
        </p>
      </Card>
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="flex flex-col">
          <span className="text-sm font-semibold uppercase tracking-wide text-brand">For workers</span>
          <h2 className="mt-3 text-2xl font-semibold text-slate-950">I want to be found for work</h2>
          <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">
            Create a profile with your skills and experience. Employers who need your skills contact you directly. It is free.
          </p>
          <ActionForm action={transitionLegacyAccount} className="mt-6">
            <input type="hidden" name="role" value="CANDIDATE" />
            <SubmitButton>Continue as a worker</SubmitButton>
          </ActionForm>
        </Card>
        <Card className="flex flex-col">
          <span className="text-sm font-semibold uppercase tracking-wide text-blue-700">For hiring teams</span>
          <h2 className="mt-3 text-2xl font-semibold text-slate-950">I want to hire</h2>
          <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">
            Search worker profiles by skill, then unlock the contact details of the person you choose.
          </p>
          <ActionForm action={transitionLegacyAccount} className="mt-6">
            <input type="hidden" name="role" value="EMPLOYER" />
            <SubmitButton variant="dark">Continue as an employer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </main>
  );
}
