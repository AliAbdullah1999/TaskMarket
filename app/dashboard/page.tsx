import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProgressChecklist } from "@/components/dashboard";
import { LegacyAccountMigration } from "@/components/legacy-account-migration";
import { Badge, Card, Icon, Notice, PageHeader, StatTile, WithIcon, buttonClass, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES, EMPLOYER_PLAN_ACCESS, EMPLOYER_PLAN_ORDER, PLANS, RENEWAL_WINDOW_DAYS, isEmployerPlanKey } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getActiveMembership } from "@/lib/entitlements";
import { formatDate, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { SEARCHABLE_CANDIDATE_WHERE } from "@/lib/services/candidates";
import { getCvSummary } from "@/lib/services/cv";
import { hireTypeLabels, listUnlocks } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.userType === "ADMIN") redirect("/admin");
  if (user.userType === "CANDIDATE") return <WorkerDashboard user={user} />;
  if (user.userType === "EMPLOYER") return <EmployerDashboard user={user} />;
  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-6 sm:py-10">
      <LegacyAccountMigration user={user} />
    </main>
  );
}

type SignedIn = Awaited<ReturnType<typeof requireUser>>;

/** A worker's whole workspace: what employers see of them, and what is still missing. */
async function WorkerDashboard({ user }: { user: SignedIn }) {
  const [profile, cv] = await Promise.all([prisma.candidateProfile.findUnique({ where: { userId: user.id } }), getCvSummary(user.id)]);
  const steps = [
    { label: "Confirm your email address", short: "confirm your email", href: "/verify-email", done: Boolean(user.emailVerifiedAt) },
    { label: "Add a headline, such as your trade or job title", short: "add your trade", href: "/profile", done: Boolean(profile?.headline) },
    { label: "List your skills", short: "list your skills", href: "/profile", done: Boolean(profile?.skills.length) },
    { label: "Add your years of experience", short: "add your experience", href: "/profile", done: profile?.experienceYears != null },
    { label: "Describe your experience", short: "describe your work", href: "/profile", done: Boolean(profile?.summary) },
    { label: "Add your mobile number", short: "add your mobile number", href: "/account", done: Boolean(user.phone) },
    { label: "Upload your CV (optional)", short: "upload your CV", href: "/profile#cv", done: Boolean(cv) },
  ];
  const done = steps.filter((step) => step.done).length;
  const nextStep = steps.find((step) => !step.done);
  const visible = Boolean(profile?.isPublic && user.emailVerifiedAt);

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Your workspace"
        title={`Welcome, ${user.fullName.split(" ")[0]}`}
        description="Keep your profile complete and up to date. Employers search for workers with your skills and contact you directly."
        action={<Link href="/profile" className={buttonClass.primary}>Update my profile</Link>}
      />
      {!visible ? (
        <Notice tone="warning" title="Employers cannot find you yet" className="mb-6">
          {!user.emailVerifiedAt ? "Confirm your email address with the code we sent you. " : ""}
          {profile && !profile.isPublic ? <>Your profile is hidden: turn on “Show my profile to employers” on <Link href="/profile#visibility" className="font-semibold underline">your profile page</Link>.</> : ""}
        </Notice>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-950">What employers see</h2>
            <Badge tone={visible ? "green" : "slate"}>{visible ? "Visible to employers" : "Not visible"}</Badge>
          </div>
          <p className="mt-5 text-xl font-bold tracking-tight text-slate-950">{profile?.headline || "No headline yet"}</p>
          <p className="mt-1 text-sm text-slate-600">
            {user.city ?? "Location not set"}
            {profile?.experienceYears != null ? ` · ${profile.experienceYears} ${profile.experienceYears === 1 ? "year" : "years"} of experience` : ""}
          </p>
          {profile?.skills.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {profile.skills.map((skill) => <span key={skill} className="rounded-full bg-surface-sunken px-3 py-1.5 text-sm font-medium text-slate-700">{skill}</span>)}
            </div>
          ) : <p className="mt-4 text-sm text-slate-500">No skills listed yet. Employers search by skill, so add yours.</p>}
          {profile?.summary ? <p className="mt-5 whitespace-pre-line text-sm leading-7 text-slate-700">{redactContact(profile.summary)}</p> : null}
          <div className="mt-6 rounded-xl bg-surface-muted p-4 text-sm leading-6 text-slate-600">
            <p className="flex items-center gap-2 font-semibold text-slate-900"><Icon name="lock" className="h-4 w-4 text-brand" />Your name, mobile number, email and CV stay hidden</p>
            <p className="mt-1">They are shown only to an employer who has selected you and paid the service fee. You never pay anything, and you do not need to apply anywhere.</p>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg font-bold text-slate-950">Profile checklist</h2>
            <div className="mt-4"><ProgressChecklist steps={steps} done={done} /></div>
            {nextStep ? (
              <Link href={nextStep.href} className={`${buttonClass.primary} mt-5 w-full`}>Next: {nextStep.short}<Icon name="arrow-right" /></Link>
            ) : (
              <p className="mt-4 flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2.5 text-sm font-semibold text-brand-ink"><Icon name="check" className="h-4 w-4" />Your profile is complete</p>
            )}
          </Card>
          <Card>
            <h2 className="text-lg font-bold text-slate-950">How it works</h2>
            <ol className="mt-3 space-y-3 text-sm leading-6 text-slate-700">
              <li><span className="font-semibold text-slate-900">1. You keep your profile current.</span> That is all you need to do here.</li>
              <li><span className="font-semibold text-slate-900">2. Employers find you by skill.</span> They see your skills and experience, not who you are.</li>
              <li><span className="font-semibold text-slate-900">3. An employer contacts you.</span> By phone or email, directly. Work, wages and terms are agreed between you and the employer.</li>
            </ol>
          </Card>
        </div>
      </div>
    </main>
  );
}

async function EmployerDashboard({ user }: { user: SignedIn }) {
  const now = new Date();
  const [membership, workers, unlocks] = await Promise.all([
    getActiveMembership(prisma, user.id, EMPLOYER_PLAN_ORDER, now),
    prisma.candidateProfile.count({ where: SEARCHABLE_CANDIDATE_WHERE }),
    listUnlocks(user),
  ]);
  const unlocked = unlocks.filter((item) => item.contact);
  const waiting = unlocks.filter((item) => item.status === "PENDING");
  const spent = unlocked.reduce((sum, item) => sum + item.amount, 0);
  const planKey = membership && isEmployerPlanKey(membership.plan) ? membership.plan : null;
  const access = planKey ? EMPLOYER_PLAN_ACCESS[planKey] : null;
  const daysLeft = membership?.currentPeriodEnd ? Math.max(0, Math.ceil((membership.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000)) : null;
  // The three things a new employer has to do, in order. The card disappears once all are done.
  const setup = [
    { label: "Confirm your email address", done: Boolean(user.emailVerifiedAt), href: "/verify-email", cta: "Confirm email" },
    { label: "Choose a plan", done: Boolean(membership), href: "/pricing", cta: "Compare plans" },
    { label: "Unlock your first worker", done: unlocks.length > 0, href: "/candidates", cta: "Find workers" },
  ];
  const setupDone = setup.filter((step) => step.done).length;
  const nextStep = setup.find((step) => !step.done);

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Hiring workspace"
        title={`Welcome, ${user.fullName.split(" ")[0]}`}
        description="Find workers with the skills you need, unlock the contact details of the person you choose, and hire them directly."
        action={<Link href="/contacts" className={buttonClass.secondary}>Unlocked contacts</Link>}
      />
      {membership ? (
        <form action="/candidates" role="search" className="mb-6 grid gap-3 rounded-2xl border border-line bg-white p-4 shadow-card sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end sm:p-5">
          <label className="block">
            <span className={labelClass}>Who do you need?</span>
            <WithIcon icon="search"><input name="q" maxLength={100} placeholder="e.g. electrician, driver, accountant" className={`${inputClass} pl-11`} /></WithIcon>
          </label>
          <label className="block">
            <span className={labelClass}>City</span>
            <select name="city" defaultValue="" className={inputClass}>
              <option value="">All cities</option>
              {CITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <button type="submit" className={buttonClass.primary}>Search workers</button>
        </form>
      ) : null}
      {setupDone < setup.length ? (
        <Card className="mb-6 border-emerald-100 bg-brand-soft/50">
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Get set up to hire</h2>
              <div className="mt-4 max-w-xl"><ProgressChecklist steps={setup} done={setupDone} /></div>
            </div>
            {nextStep ? <Link href={nextStep.href} className={buttonClass.primary}>{nextStep.cta}<Icon name="arrow-right" /></Link> : null}
          </div>
          {!membership ? <p className="mt-4 text-sm text-slate-600">Searching worker profiles needs an active plan, from {formatPKR(PLANS.EMPLOYER_BASIC.price)} a year.</p> : null}
        </Card>
      ) : null}
      {daysLeft !== null && daysLeft <= 30 ? (
        <Notice tone="warning" title={`Your plan ends in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`} className="mb-6">
          Plans do not renew by themselves. You can renew in the last {RENEWAL_WINDOW_DAYS} days. <Link href="/pricing" className="font-semibold underline">Open your plan</Link>
        </Notice>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Workers available" value={workers.toLocaleString()} hint="Profiles you can search" />
        <StatTile label="Contacts unlocked" value={unlocked.length.toLocaleString()} />
        <StatTile label="Awaiting confirmation" value={waiting.length.toLocaleString()} hint="Transfer payments being checked" />
        <StatTile label="Service fees paid" value={formatPKR(spent)} />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-950">Recently unlocked</h2>
            <Link href="/contacts" className="text-sm font-semibold text-brand hover:underline">All contacts →</Link>
          </div>
          {unlocked.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {unlocked.slice(0, 6).map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{item.contact!.fullName}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{redactContact(item.profile?.headline) ?? "Worker"} · {hireTypeLabels[item.hireType].worker}{item.replacesId ? " (replacement)" : ""} · unlocked {formatDate(item.unlockedAt)}</p>
                  </div>
                  <div className="text-sm">{item.contact!.phone ? <a href={`tel:${item.contact!.phone}`} className="font-semibold text-brand hover:underline">{item.contact!.phone}</a> : <a href={`mailto:${item.contact!.email}`} className="font-semibold text-brand hover:underline">{item.contact!.email}</a>}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm leading-6 text-slate-600">You have not unlocked any worker yet. Search profiles, open the one that fits and unlock the contact details.</p>
          )}
        </Card>
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg font-bold text-slate-950">Your plan</h2>
            {membership ? (
              <>
                <div className="mt-2"><Badge tone="green">{planKey ? PLANS[planKey].name : "Plan"} active</Badge></div>
                <p className="mt-2 text-sm text-slate-600">Until {formatDate(membership.currentPeriodEnd)}{daysLeft !== null ? ` (${daysLeft.toLocaleString()} ${daysLeft === 1 ? "day" : "days"} left)` : ""}. It does not renew by itself.</p>
              </>
            ) : <p className="mt-2 text-sm text-slate-600">No active plan.</p>}
            <Link href="/pricing" className="mt-3 inline-flex text-sm font-semibold text-brand hover:underline">Plan and billing →</Link>
          </Card>
          <Card>
            <h2 className="text-lg font-bold text-slate-950">Service fees</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-600">{hireTypeLabels.DAILY_WAGE.worker}</dt><dd className="font-semibold tabular-nums text-slate-950">{formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_BASIC).fees.DAILY_WAGE)}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-600">{hireTypeLabels.SALARIED.worker}</dt><dd className="font-semibold tabular-nums text-slate-950">{access && !access.workTypes.includes("SALARIED") ? <span className="font-normal text-slate-500">Pro or Business</span> : formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH).fees.SALARIED)}</dd></div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-slate-500">Set by the worker&apos;s category{planKey ? ` and your ${PLANS[planKey].name} plan` : ""}. A salaried hiring includes two free replacements. Wages are between you and the worker.</p>
          </Card>
        </div>
      </div>
    </main>
  );
}
