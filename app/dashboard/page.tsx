import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProgressChecklist } from "@/components/dashboard";
import { availabilityText } from "@/components/worker-facts";
import { FreshnessCard } from "@/components/worker-profile-sections";
import { LegacyAccountMigration } from "@/components/legacy-account-migration";
import { Avatar, Badge, Card, Icon, Notice, PageHeader, StatTile, WithIcon, buttonClass, inputClass, panelLabel, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES, EMPLOYER_PLAN_ACCESS, EMPLOYER_PLAN_ORDER, PLANS, RENEWAL_WINDOW_DAYS, isEmployerPlanKey } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getActiveMembership } from "@/lib/entitlements";
import { formatDate, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { SEARCHABLE_CANDIDATE_WHERE } from "@/lib/services/candidates";
import { getCvSummary } from "@/lib/services/cv";
import { getCompleteness } from "@/lib/services/freshness";
import { countUnreadNotifications } from "@/lib/services/inbox";
import { WORKER_VERIFICATION_KINDS, getVerificationSummary, verificationKindLabels, verificationStatusMeta } from "@/lib/services/verification";
import { hireTypeLabels, listUnlocks } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.userType === "ADMIN") redirect("/admin");
  if (user.userType === "CANDIDATE") return <WorkerDashboard user={user} />;
  if (user.userType === "EMPLOYER") return <EmployerDashboard user={user} />;
  return (
    <main className={`${workspaceMain} max-w-3xl`}>
      <LegacyAccountMigration user={user} />
    </main>
  );
}

type SignedIn = Awaited<ReturnType<typeof requireUser>>;

/** A worker's whole workspace: what employers see of them, and what is still missing. */
async function WorkerDashboard({ user }: { user: SignedIn }) {
  const [profile, cv, completeness, verification] = await Promise.all([
    prisma.candidateProfile.findUnique({ where: { userId: user.id } }),
    getCvSummary(user.id),
    getCompleteness(user.id),
    getVerificationSummary(user.id, WORKER_VERIFICATION_KINDS),
  ]);
  const availability = profile ? availabilityText(profile) : null;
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
    <main className={`${workspaceMain} max-w-6xl`}>
      <PageHeader
        eyebrow="Your workspace"
        title={`Welcome, ${user.fullName.split(" ")[0]}`}
        description="Keep your profile complete and up to date. Employers search for workers with your skills and contact you directly."
        action={<Link href="/profile" className={buttonClass.primary}>Update my profile</Link>}
      />
      {!visible ? (
        <Notice tone="warning" title="Employers cannot find you yet" className="mb-8">
          {!user.emailVerifiedAt ? "Confirm your email address with the code we sent you. " : ""}
          {profile && !profile.isPublic ? <>Your profile is hidden: turn on “Show my profile to employers” on <Link href="/profile#visibility" className="font-semibold underline">your profile page</Link>.</> : ""}
        </Notice>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden !p-0">
          <div className="p-7 sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={panelLabel}>What employers see</p>
              <Badge tone={visible ? "green" : "slate"}>{visible ? "Visible to employers" : "Not visible"}</Badge>
            </div>
            <div className="mt-6 flex items-center gap-4">
              <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="user" className="h-6 w-6" /></span>
              <div className="min-w-0">
                <p className="text-2xl font-semibold tracking-tight text-slate-950">{profile?.headline || "No headline yet"}</p>
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                  <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />{user.city ?? "Location not set"}</span>
                  {profile?.experienceYears != null ? <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="h-4 w-4 text-slate-400" />{profile.experienceYears} {profile.experienceYears === 1 ? "year" : "years"} of experience</span> : null}
                </p>
              </div>
            </div>
            {profile?.skills.length ? (
              <div className="mt-6 flex flex-wrap gap-2">
                {profile.skills.map((skill) => <span key={skill} className="rounded-full bg-surface-sunken px-3.5 py-1.5 text-sm font-medium text-slate-700">{skill}</span>)}
              </div>
            ) : <p className="mt-6 text-sm text-slate-500">No skills listed yet. Employers search by skill, so add yours.</p>}
            {profile?.summary ? <p className="mt-6 whitespace-pre-line leading-[1.6] text-slate-700">{redactContact(profile.summary)}</p> : null}
          </div>
          <div className="bg-ink px-7 py-6 text-white sm:px-9">
            <p className="flex items-center gap-2.5 font-semibold"><Icon name="lock" className="h-4 w-4 text-gold" />Your name, mobile number, email and CV stay hidden</p>
            <p className="mt-2 text-sm leading-6 text-white/70">They are shown only to an employer who has selected you and paid the service fee. You never pay anything, and you do not need to apply anywhere.</p>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <p className={panelLabel}>Profile checklist</p>
            <div className="mt-5"><ProgressChecklist steps={steps} done={done} /></div>
            {nextStep ? (
              <Link href={nextStep.href} className={`${buttonClass.primary} mt-6 w-full`}>Next: {nextStep.short}<Icon name="arrow-right" /></Link>
            ) : (
              <p className="mt-5 flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-3 text-sm font-semibold text-brand-ink"><Icon name="check" className="h-4 w-4" />Your profile is complete</p>
            )}
          </Card>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={panelLabel}>When you can work</p>
              <Badge tone={availability ? availability.tone : "slate"}>{availability ? availability.label : "Not set"}</Badge>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">{availability ? "Employers searching for workers who are free see this on your profile." : "Tell employers when you are free. Those searching for someone who can start now will find you."}</p>
            <Link href="/profile#availability" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">{availability ? "Change availability" : "Set availability"}<Icon name="arrow-right" /></Link>
          </Card>
          <Card>
            <p className={panelLabel}>Verification</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {verification.map((item) => (
                <li key={item.kind} className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">{verificationKindLabels[item.kind].name}</span>
                  <Badge tone={verificationStatusMeta[item.state].tone}>{verificationStatusMeta[item.state].label}</Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-5 text-slate-500">Checks are done by our team. Employers can search for checked workers.</p>
            <Link href="/verification" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Open verification<Icon name="arrow-right" /></Link>
          </Card>
          <FreshnessCard profile={profile} steps={completeness.steps} score={completeness.score} />
          <Card>
            <p className={panelLabel}>How it works</p>
            <ol className="mt-5 space-y-5 text-sm leading-6 text-slate-600">
              {[
                ["You keep your profile current.", "That is all you need to do here."],
                ["Employers find you by skill.", "They see your skills and experience, not who you are."],
                ["An employer contacts you.", "By phone or email, directly. Work, wages and terms are agreed between you and the employer."],
              ].map(([lead, rest], index) => (
                <li key={lead} className="flex gap-3.5">
                  <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-xs font-semibold tabular-nums text-slate-700">{index + 1}</span>
                  <span><span className="font-semibold text-slate-950">{lead}</span> {rest}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </main>
  );
}

async function EmployerDashboard({ user }: { user: SignedIn }) {
  const now = new Date();
  const [membership, workers, unlocks, savedWorkers, savedSearches, unread, employerProfile] = await Promise.all([
    getActiveMembership(prisma, user.id, EMPLOYER_PLAN_ORDER, now),
    prisma.candidateProfile.count({ where: SEARCHABLE_CANDIDATE_WHERE }),
    listUnlocks(user),
    prisma.savedCandidate.count({ where: { employerId: user.id } }),
    prisma.savedSearch.count({ where: { employerId: user.id } }),
    countUnreadNotifications(user.id),
    prisma.employerProfile.findUnique({ where: { userId: user.id }, select: { verified: true } }),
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
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader
        eyebrow="Hiring workspace"
        title={`Welcome, ${user.fullName.split(" ")[0]}`}
        description="Find workers with the skills you need, unlock the contact details of the person you choose, and hire them directly."
        action={<Link href="/contacts" className={buttonClass.secondary}>Unlocked contacts</Link>}
      />
      {membership ? (
        <section className="mb-8 rounded-2xl bg-ink p-6 text-white shadow-raised sm:p-8">
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Who do you need?</h2>
          <p className="mt-1.5 text-sm text-white/70">{workers.toLocaleString()} worker {workers === 1 ? "profile" : "profiles"} to search by skill, city and experience.</p>
          <form action="/candidates" role="search" className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-white/80">Trade or skill</span>
              <WithIcon icon="search"><input name="q" maxLength={100} placeholder="e.g. electrician, driver, accountant" className={`${inputClass} min-h-12 border-transparent pl-11`} /></WithIcon>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-white/80">City</span>
              <select name="city" defaultValue="" className={`${inputClass} min-h-12 border-transparent`}>
                <option value="">All cities</option>
                {CITIES.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-surface px-6 text-sm font-semibold text-ink hover:bg-white">Search workers<Icon name="arrow-right" /></button>
          </form>
        </section>
      ) : null}
      {setupDone < setup.length ? (
        <Card className="mb-8 sm:p-8">
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
              <p className={panelLabel}>Getting started</p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">Get set up to hire</h2>
              <div className="mt-5 max-w-xl"><ProgressChecklist steps={setup} done={setupDone} /></div>
            </div>
            {nextStep ? <Link href={nextStep.href} className={buttonClass.primary}>{nextStep.cta}<Icon name="arrow-right" /></Link> : null}
          </div>
          {!membership ? <p className="mt-5 border-t border-line pt-5 text-sm text-slate-600">Searching worker profiles needs an active plan, from {formatPKR(PLANS.EMPLOYER_BASIC.price)} a year.</p> : null}
        </Card>
      ) : null}
      {daysLeft !== null && daysLeft <= 30 ? (
        <Notice tone="warning" title={`Your plan ends in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`} className="mb-8">
          Plans do not renew by themselves. You can renew in the last {RENEWAL_WINDOW_DAYS} days. <Link href="/pricing" className="font-semibold underline">Open your plan</Link>
        </Notice>
      ) : null}
      <div className="grid grid-cols-2 gap-4 sm:gap-6 xl:grid-cols-4">
        <StatTile label="Workers available" value={workers.toLocaleString()} hint="Profiles you can search" />
        <StatTile label="Contacts unlocked" value={unlocked.length.toLocaleString()} />
        <StatTile label="Awaiting confirmation" value={waiting.length.toLocaleString()} hint="Transfer payments being checked" />
        <StatTile label="Service fees paid" value={formatPKR(spent)} />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="!p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6 sm:px-7 sm:pt-7">
            <p className={panelLabel}>Recently unlocked</p>
            <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">All contacts<Icon name="arrow-right" /></Link>
          </div>
          {unlocked.length ? (
            <ul className="mt-3 divide-y divide-line px-6 pb-3 sm:px-7">
              {unlocked.slice(0, 6).map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Avatar name={item.contact!.fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-950">{item.contact!.fullName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{redactContact(item.profile?.headline) ?? "Worker"} · {hireTypeLabels[item.hireType].worker}{item.replacesId ? " (replacement)" : ""} · unlocked {formatDate(item.unlockedAt)}</p>
                    </div>
                  </div>
                  <div className="text-sm tabular-nums">{item.contact!.phone ? <a href={`tel:${item.contact!.phone}`} className="font-semibold text-brand hover:underline">{item.contact!.phone}</a> : <a href={`mailto:${item.contact!.email}`} className="font-semibold text-brand hover:underline">{item.contact!.email}</a>}</div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-6 pb-8 pt-6 sm:px-7">
              <p className="max-w-md leading-[1.6] text-slate-600">You have not unlocked any worker yet. Search profiles, open the one that fits and unlock the contact details.</p>
            </div>
          )}
        </Card>
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={panelLabel}>Shortlist and alerts</p>
              <Badge tone={employerProfile?.verified ? "green" : "slate"}>{employerProfile?.verified ? "Verified employer" : "Not verified"}</Badge>
            </div>
            <ul className="mt-4 divide-y divide-line text-sm">
              {([["/saved", "Saved workers", savedWorkers], ["/saved-searches", "Saved searches", savedSearches], ["/notifications", "Unread notifications", unread]] as const).map(([href, label, count]) => (
                <li key={href}><Link href={href} className="flex items-center justify-between gap-3 py-3 text-slate-700 hover:text-brand"><span>{label}</span><span className="text-base font-semibold tabular-nums text-slate-950">{count.toLocaleString()}</span></Link></li>
              ))}
            </ul>
            {!employerProfile?.verified ? <Link href="/verification" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Verify your business<Icon name="arrow-right" /></Link> : null}
          </Card>
          <Card>
            <p className={panelLabel}>Your plan</p>
            {membership ? (
              <>
                <p className="mt-3 flex items-center gap-3 text-2xl font-semibold tracking-tight text-slate-950">{planKey ? PLANS[planKey].name : "Plan"}<Badge tone="green">Active</Badge></p>
                <p className="mt-2 text-sm leading-6 text-slate-600">Until {formatDate(membership.currentPeriodEnd)}{daysLeft !== null ? ` (${daysLeft.toLocaleString()} ${daysLeft === 1 ? "day" : "days"} left)` : ""}. It does not renew by itself.</p>
              </>
            ) : <p className="mt-3 text-slate-600">No active plan.</p>}
            <Link href="/pricing" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Plan and billing<Icon name="arrow-right" /></Link>
          </Card>
          <Card>
            <p className={panelLabel}>Service fees</p>
            <dl className="mt-4 divide-y divide-line text-sm">
              <div className="flex items-center justify-between gap-3 py-3"><dt className="text-slate-600">{hireTypeLabels.DAILY_WAGE.worker}</dt><dd className="text-base font-semibold tabular-nums text-slate-950">{formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_BASIC).fees.DAILY_WAGE)}</dd></div>
              <div className="flex items-center justify-between gap-3 py-3"><dt className="text-slate-600">{hireTypeLabels.SALARIED.worker}</dt><dd className="text-base font-semibold tabular-nums text-slate-950">{access && !access.workTypes.includes("SALARIED") ? <span className="text-sm font-normal text-slate-500">Pro or Business</span> : formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH).fees.SALARIED)}</dd></div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-slate-500">Set by the worker&apos;s category{planKey ? ` and your ${PLANS[planKey].name} plan` : ""}. A salaried hiring includes two free replacements. Wages are between you and the worker.</p>
          </Card>
        </div>
      </div>
    </main>
  );
}
