import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActivityFeed, AttentionList, DashboardSection, StatusRow, type ActivityItem, type AttentionItem } from "@/components/dashboard";
import { availabilityText } from "@/components/worker-facts";
import { LegacyAccountMigration } from "@/components/legacy-account-migration";
import { Avatar, Badge, Icon, Notice, PageHeader, StatTile, WithIcon, buttonClass, buttonSize, inputClass, linkClass, workspaceMain, type IconName } from "@/components/ui";
import { confirmMyProfile } from "@/app/actions/worker";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { requireUser } from "@/lib/auth";
import { CITIES, EMPLOYER_PLAN_ACCESS, PLANS, RENEWAL_WINDOW_DAYS, TRADE_EXAMPLES, isEmployerPlanKey, reconfirmDays } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDate, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { getBillingOverview } from "@/lib/services/billing";
import { SEARCHABLE_CANDIDATE_WHERE } from "@/lib/services/candidates";
import { getCvSummary } from "@/lib/services/cv";
import { freshnessMeta, freshnessOf, getCompleteness } from "@/lib/services/freshness";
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

/** Where a worker goes to complete each part of the profile-completeness checklist. */
const STEP_LINKS: Record<string, string> = {
  headline: "/profile#work", summary: "/profile#work", skills: "/profile#work", experience: "/profile#work", phone: "/account#details", availability: "/profile#availability",
  pay: "/profile#pay", education: "/profile#education", languages: "/profile#education", preferences: "/profile#place", cv: "/profile#cv", portfolio: "/portfolio",
};

/**
 * A worker's workspace answers four questions in order: is my profile complete, can employers
 * find me, what is missing, and what do employers see.
 */
async function WorkerDashboard({ user }: { user: SignedIn }) {
  const [profile, cv, completeness, verification] = await Promise.all([
    prisma.candidateProfile.findUnique({ where: { userId: user.id } }),
    getCvSummary(user.id),
    getCompleteness(user.id),
    getVerificationSummary(user.id, WORKER_VERIFICATION_KINDS),
  ]);
  const availability = profile ? availabilityText(profile) : null;
  const visible = Boolean(profile?.isPublic && user.emailVerifiedAt);
  const missing = completeness.steps.filter((step) => !step.done);
  const next = missing[0];
  const freshness = profile ? freshnessOf(profile.lastConfirmedAt) : null;
  const stale = freshness === "NEEDS_CONFIRMATION" || freshness === "INACTIVE";

  return (
    <main className={`${workspaceMain} max-w-6xl`}>
      <PageHeader
        eyebrow="Your workspace"
        title={`Welcome back, ${user.fullName.split(" ")[0]}!`}
        description="Keep your profile complete and current. Employers search for workers with your skills and contact you directly."
        action={<><span className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-inset ${visible ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}><Icon name={visible ? "eye" : "eye-off"} />{visible ? "Profile visible" : "Profile not visible"}</span><Link href="/profile" className={buttonClass.secondary}>Edit my profile<Icon name="arrow-right" /></Link></>}
      />

      {!visible ? (
        <Notice tone="warning" title="Employers cannot find you yet" className="mb-6">
          {!user.emailVerifiedAt ? <>Confirm your email address with the code we sent you. <Link href="/verify-email" className="font-semibold underline">Enter the code</Link>. </> : null}
          {profile && !profile.isPublic ? <>Your profile is hidden: turn on “Show my profile to employers” on <Link href="/profile#visibility" className="font-semibold underline">your profile page</Link>.</> : null}
          {!profile ? <>Start by adding your trade and skills on <Link href="/profile" className="font-semibold underline">your profile page</Link>.</> : null}
        </Notice>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* Profile health: how complete, and exactly what is missing */}
        <section aria-labelledby="health-heading" className="rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex flex-wrap items-center gap-5 border-b border-line p-5 sm:p-6">
            <div
              role="img"
              aria-label={`Profile ${completeness.score}% complete`}
              className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full"
              style={{ background: `conic-gradient(var(--color-brand) ${completeness.score * 3.6}deg, var(--color-brand-soft-strong) 0deg)` }}
            >
              <span className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-surface text-2xl font-semibold tabular-nums text-slate-950">{completeness.score}%</span>
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="health-heading" className="text-lg font-semibold text-slate-950">Profile health</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {missing.length ? `${missing.length} ${missing.length === 1 ? "part is" : "parts are"} still missing. A fuller profile appears in more searches.` : "Every part of your profile is filled in."}
              </p>
              {next ? <Link href={STEP_LINKS[next.key] ?? "/profile"} className={`${buttonClass.primary} ${buttonSize.sm} mt-3`}>Next: add {next.label.toLowerCase()}<Icon name="arrow-right" /></Link> : null}
            </div>
          </div>
          {missing.length ? (
            <ul className="divide-y divide-line">
              {missing.map((step) => (
                <li key={step.key}>
                  <Link href={STEP_LINKS[step.key] ?? "/profile"} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted sm:px-6">
                    <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-300" />
                    <span className="flex-1 text-sm font-medium text-slate-900">{step.label}<span className="sr-only"> (missing)</span></span>
                    <span className="text-[13px] font-semibold text-brand">Add</span>
                    <Icon name="arrow-right" className="h-4 w-4 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 px-5 py-4 text-sm font-medium text-brand-ink sm:px-6"><Icon name="check" className="text-brand" />Your profile is complete</p>
          )}
          {profile && freshness ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-muted px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">Is it still correct? <Badge tone={freshnessMeta[freshness].tone}>{freshnessMeta[freshness].label}</Badge></p>
                <p className="mt-1 text-[13px] leading-5 text-slate-600">Last confirmed {formatDate(profile.lastConfirmedAt)}. {stale ? "Employers now see profiles confirmed recently before yours." : `We ask every ${reconfirmDays()} days so employers know it is current.`}</p>
              </div>
              <ActionForm action={confirmMyProfile}>
                <SubmitButton variant={stale ? "primary" : "secondary"} className="!min-h-9 !px-3.5 text-[13px]">Yes, still correct</SubmitButton>
              </ActionForm>
            </div>
          ) : null}
        </section>

        {/* Profile status: the facts an employer's search depends on */}
        <DashboardSection title="Profile status" description="What decides whether and how employers find you">
          <ul className="divide-y divide-line">
            <StatusRow label="Shown in worker search" href="/profile#visibility" action="Change"><Badge tone={profile?.isPublic ? "green" : "slate"}>{profile?.isPublic ? "Visible" : "Hidden"}</Badge></StatusRow>
            <StatusRow label="Email address" href={user.emailVerifiedAt ? undefined : "/verify-email"} action="Confirm"><Badge tone={user.emailVerifiedAt ? "green" : "amber"}>{user.emailVerifiedAt ? "Confirmed" : "Not confirmed"}</Badge></StatusRow>
            <StatusRow label="CV" href="/profile#cv" action={cv ? "Replace" : "Upload"}><Badge tone={cv ? "green" : "slate"}>{cv ? "Uploaded" : "Not uploaded"}</Badge></StatusRow>
            <StatusRow label="When you can work" href="/profile#availability" action={availability ? "Change" : "Set"}><Badge tone={availability ? availability.tone : "slate"}>{availability ? availability.label : "Not set"}</Badge></StatusRow>
            {verification.map((item) => (
              <StatusRow key={item.kind} label={verificationKindLabels[item.kind].name} href="/verification" action="Open"><Badge tone={verificationStatusMeta[item.state].tone}>{verificationStatusMeta[item.state].label}</Badge></StatusRow>
            ))}
          </ul>
          <p className="border-t border-line px-5 py-3 text-[13px] leading-5 text-slate-500 sm:px-6">When your profile is hidden, employers cannot find it in worker search. Your account and previously unlocked contacts are not deleted.</p>
        </DashboardSection>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* What an employer sees before unlocking */}
        <DashboardSection title="What employers see" description="Your public profile, before anyone unlocks your contact" href="/profile" cta="Edit">
          <div className="p-5 sm:p-6">
            <p className="text-xl font-semibold tracking-tight text-slate-950">{redactContact(profile?.headline) ?? "No headline yet"}</p>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="text-slate-400" />{user.city ?? "City not set"}</span>
              {profile?.experienceYears != null ? <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="text-slate-400" />{profile.experienceYears} {profile.experienceYears === 1 ? "year" : "years"} of experience</span> : null}
              {profile ? <span className="inline-flex items-center gap-1.5"><Icon name="clock" className="text-slate-400" />{hireTypeLabels[profile.workType].worker}</span> : null}
            </p>
            {profile?.skills.length ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {profile.skills.map((skill) => <li key={skill} className="rounded-md bg-surface-sunken px-2.5 py-1 text-[13px] font-medium text-slate-700">{skill}</li>)}
              </ul>
            ) : <p className="mt-4 text-sm text-slate-500">No skills listed yet. Employers search by skill, so add yours.</p>}
            {profile?.summary ? <p className="mt-4 line-clamp-4 whitespace-pre-line text-[15px] leading-[1.6] text-slate-700">{redactContact(profile.summary)}</p> : null}
          </div>
          <div className="flex gap-3 border-t border-brand-soft-strong bg-brand-soft px-5 py-4 sm:px-6">
            <Icon name="lock" className="mt-0.5 h-[18px] w-[18px] text-brand" />
            <div>
              <p className="text-sm font-semibold text-brand-ink">Your name, mobile number, email and CV stay private</p>
              <p className="mt-1 text-[13px] leading-5 text-slate-700">They are shown only to an employer who unlocks your contact and pays the service fee. You never pay anything, and you do not need to apply anywhere.</p>
            </div>
          </div>
        </DashboardSection>

        <DashboardSection title="Account and security">
          <ul className="divide-y divide-line">
            {([
              ["/account", "settings", "Account settings", "Name, city, mobile number and email"],
              ["/account#two-step", "shield", "Password and two-step sign-in", "Change your password or add a second step"],
              ["/account#sessions", "lock", "Signed-in devices", "Sign out everywhere if a device is lost"],
              ["/account#data", "file", "Your data", "Download your information or delete your account"],
            ] as const).map(([href, icon, label, detail]) => (
              <li key={href}>
                <Link href={href} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted sm:px-6">
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-slate-600"><Icon name={icon} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-900">{label}</span><span className="block text-[13px] text-slate-500">{detail}</span></span>
                  <Icon name="arrow-right" className="h-4 w-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        </DashboardSection>
      </div>
    </main>
  );
}

/**
 * An employer's workspace. Search comes first; under it the numbers, what is waiting, the
 * plan, what happened recently and the contacts already unlocked.
 */
async function EmployerDashboard({ user }: { user: SignedIn }) {
  const now = new Date();
  const [billing, workers, unlocks, savedWorkers, savedSearches, unread, employerProfile] = await Promise.all([
    getBillingOverview(user, now),
    prisma.candidateProfile.count({ where: SEARCHABLE_CANDIDATE_WHERE }),
    listUnlocks(user),
    prisma.savedCandidate.count({ where: { employerId: user.id } }),
    prisma.savedSearch.count({ where: { employerId: user.id } }),
    countUnreadNotifications(user.id),
    prisma.employerProfile.findUnique({ where: { userId: user.id }, select: { verified: true } }),
  ]);
  const membership = billing?.membership.active ?? null;
  const pendingPlan = billing?.membership.pending ?? null;
  const upcoming = billing?.membership.upcoming ?? null;
  const unlocked = unlocks.filter((item) => item.contact);
  const waiting = unlocks.filter((item) => item.status === "PENDING");
  const feesPaid = unlocked.reduce((sum, item) => sum + item.amount, 0);
  const planKey = membership && isEmployerPlanKey(membership.plan) ? membership.plan : null;
  const access = planKey ? EMPLOYER_PLAN_ACCESS[planKey] : null;
  const daysLeft = membership?.currentPeriodEnd ? Math.max(0, Math.ceil((membership.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000)) : null;
  const renewalOpen = Boolean(membership && billing?.membership.renewalOpensAt && now >= billing.membership.renewalOpensAt && !upcoming && !pendingPlan);

  const attention: AttentionItem[] = [
    { key: "email", count: user.emailVerifiedAt ? 0 : 1, label: "Confirm your email address", detail: "Needed before you can search or unlock", href: "/verify-email", tone: "urgent" },
    { key: "plan", count: !membership && !pendingPlan ? 1 : 0, label: "Choose a plan", detail: `Worker search needs an active plan, from ${formatPKR(PLANS.EMPLOYER_BASIC.price)} a year`, href: "/pricing", tone: "urgent" },
    { key: "plan-pending", count: pendingPlan ? 1 : 0, label: "Plan request waiting for confirmation", detail: "Our team is checking your payment", href: "/billing" },
    { key: "unlocks", count: waiting.length, label: waiting.length === 1 ? "Contact payment being checked" : "Contact payments being checked", detail: "Contact details open once the transfer is confirmed", href: "/contacts" },
    { key: "renew", count: renewalOpen ? 1 : 0, label: "Your plan can be renewed", detail: `It ends on ${formatDate(membership?.currentPeriodEnd ?? null)} and does not renew by itself`, href: "/pricing", tone: "urgent" },
    { key: "unread", count: unread, label: unread === 1 ? "Unread notification" : "Unread notifications", detail: "New workers matching your saved searches", href: "/notifications" },
  ];

  // Things that actually happened on this account, from its unlock and membership records.
  const activity: ActivityItem[] = [
    ...unlocks.map((item): ActivityItem => {
      const who = item.contact?.fullName ?? redactContact(item.profile?.headline) ?? "Worker";
      if (item.status === "UNLOCKED") return { key: `u-${item.id}`, at: item.unlockedAt ?? item.createdAt, icon: "phone", tone: "good", title: item.replacesId ? "Replacement contact unlocked" : "Contact unlocked", detail: `${who} · ${item.amount ? formatPKR(item.amount) : "no charge"}`, href: "/contacts" };
      if (item.status === "REJECTED") return { key: `u-${item.id}`, at: item.createdAt, icon: "alert", tone: "bad", title: "Contact payment not confirmed", detail: `${who} · requested on this date`, href: "/contacts" };
      return { key: `u-${item.id}`, at: item.createdAt, icon: "clock", tone: "waiting", title: "Contact payment submitted", detail: `${who} · ${formatPKR(item.amount)} by transfer`, href: "/contacts" };
    }),
    ...(billing?.entries ?? []).flatMap((entry): ActivityItem[] => {
      const name = `${PLANS[entry.plan].name} plan`;
      if (entry.paidAt) return [{ key: `m-${entry.id}`, at: entry.paidAt, icon: "plan", tone: "good", title: "Membership activated", detail: `${name}${entry.amount !== null ? ` · ${formatPKR(entry.amount)}` : ""}`, href: "/billing" }];
      if (entry.status === "REQUESTED") return [{ key: `m-${entry.id}`, at: entry.requestedAt, icon: "clock", tone: "waiting", title: "Plan payment submitted", detail: name, href: "/billing" }];
      if (entry.status === "REJECTED") return [{ key: `m-${entry.id}`, at: entry.requestedAt, icon: "alert", tone: "bad", title: "Plan request not approved", detail: `${name} · requested on this date`, href: "/billing" }];
      return [];
    }),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 7);

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader
        eyebrow="Hiring workspace"
        title={`Welcome back, ${user.fullName.split(" ")[0]}!`}
        description="Find the right people for your work."
        action={<><Link href="/contacts" className={buttonClass.secondary}><Icon name="phone" />Unlocked contacts</Link><Link href="/candidates" className={buttonClass.primary}>Search workers<Icon name="arrow-right" /></Link></>}
      />

      {/* A. Search: the strongest element on the page */}
      <section aria-labelledby="search-heading" className="rounded-3xl border border-brand-soft-strong bg-linear-to-r from-surface via-brand-subtle to-brand-soft-strong p-5 shadow-card sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <h2 id="search-heading" className="text-xl font-semibold text-slate-950 sm:text-[22px]">Who do you need?</h2>
          <p className="text-sm text-slate-600"><span className="font-semibold tabular-nums text-slate-900">{workers.toLocaleString()}</span> worker {workers === 1 ? "profile" : "profiles"} available to search</p>
        </div>
        <form action="/candidates" role="search" className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-800">Trade, skill or profession</span>
            <WithIcon icon="search"><input name="q" maxLength={100} placeholder="e.g. electrician, driver, accountant" className={`${inputClass} !min-h-12 pl-11`} /></WithIcon>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-800">City</span>
            <select name="city" defaultValue="" className={`${inputClass} !min-h-12`}>
              <option value="">All cities</option>
              {CITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <button type="submit" className={`${buttonClass.primary} ${buttonSize.lg}`}><Icon name="search" />Find workers</button>
        </form>
        {membership ? (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
            <span>Often searched:</span>
            {TRADE_EXAMPLES.slice(0, 6).map((trade) => <Link key={trade} href={`/candidates?q=${encodeURIComponent(trade)}`} className="rounded-md border border-line bg-surface px-2.5 py-1 font-medium text-slate-700 hover:border-brand hover:text-brand">{trade}</Link>)}
          </p>
        ) : (
          <p className="mt-4 flex items-center gap-2 text-[13px] text-slate-600"><Icon name="lock" className="text-slate-500" />Search results open with an active plan. <Link href="/pricing" className="font-semibold text-brand hover:underline">Compare plans</Link></p>
        )}
      </section>

      {/* B. Key numbers, each with what it counts */}
      <div className="mt-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile icon="users" label="Workers available" value={workers.toLocaleString()} hint="Public profiles in worker search today" href="/candidates" />
        <StatTile icon="phone" label="Contacts unlocked" value={unlocked.length.toLocaleString()} hint="Workers whose details you hold" href="/contacts" />
        <StatTile icon="clock" tone={waiting.length ? "attention" : "plain"} label="Payments being checked" value={waiting.length.toLocaleString()} hint="Contact fees sent by transfer" href="/contacts" />
        <StatTile icon="wallet" label="Service fees paid" value={formatPKR(feesPaid)} hint="Contact-unlock fees only, not plan payments" href="/billing" />
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <AttentionList items={attention} emptyText="Nothing is waiting on you." />

          <DashboardSection title="Recently unlocked contacts" href="/contacts" cta="All contacts">
            {unlocked.length ? (
              <ul className="divide-y divide-line">
                {unlocked.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={item.contact!.fullName} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">{item.contact!.fullName}</p>
                        <p className="truncate text-[13px] text-slate-500">{redactContact(item.profile?.headline) ?? "Worker"}{item.contact!.city ? ` · ${item.contact!.city}` : ""} · unlocked {formatDate(item.unlockedAt)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-sm">
                      {item.contact!.phone ? <a href={`tel:${item.contact!.phone}`} className="font-semibold tabular-nums text-brand hover:underline">{item.contact!.phone}</a> : <a href={`mailto:${item.contact!.email}`} className="font-semibold text-brand hover:underline">{item.contact!.email}</a>}
                      {item.profile ? <Link href={`/candidates/${item.profile.id}`} className="text-[13px] font-semibold text-slate-600 hover:text-brand">Profile</Link> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-5 py-8 text-center sm:px-6">
                <p className="mx-auto max-w-md text-sm leading-6 text-slate-600">You have not unlocked any worker yet. Search profiles, open the one that fits and unlock the contact details.</p>
                <Link href="/candidates" className={`${buttonClass.secondary} ${buttonSize.sm} mt-4`}>Find workers</Link>
              </div>
            )}
          </DashboardSection>

          <DashboardSection title="Recent activity" description="Unlocks, payments and membership changes on this account">
            <ActivityFeed items={activity} emptyText="Nothing has happened yet. Your unlocks and payments will be listed here." />
          </DashboardSection>
        </div>

        <div className="min-w-0 space-y-5">
          {/* C. Membership */}
          <DashboardSection title="Membership" href="/pricing" cta={membership ? "Manage" : "Choose a plan"}>
            <div className="p-5 sm:p-6">
              {membership && planKey ? (
                <>
                  <p className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-950">{PLANS[planKey].name}<Badge tone="green">Active</Badge></p>
                  <dl className="mt-4 space-y-2.5 text-sm">
                    <div className="flex justify-between gap-4"><dt className="text-slate-600">Ends</dt><dd className="font-medium tabular-nums text-slate-900">{formatDate(membership.currentPeriodEnd)}{daysLeft !== null ? ` (${daysLeft.toLocaleString()} ${daysLeft === 1 ? "day" : "days"})` : ""}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-600">You can search</dt><dd className="text-right font-medium text-slate-900">{access!.workTypes.map((type) => hireTypeLabels[type].worker.replace(" worker", "")).join(" and ")} workers</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-600">Renewal</dt><dd className="text-right font-medium text-slate-900">{upcoming ? `Next period starts ${formatDate(upcoming.currentPeriodStart)}` : renewalOpen ? "Open now" : `Opens in the last ${RENEWAL_WINDOW_DAYS} days`}</dd></div>
                  </dl>
                  <p className="mt-3 text-[13px] leading-5 text-slate-500">Plans do not renew by themselves and no card is charged again.</p>
                </>
              ) : pendingPlan ? (
                <>
                  <p className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-950">{PLANS[pendingPlan.plan].name}<Badge tone="amber">Pending</Badge></p>
                  <p className="mt-2 text-sm leading-6 text-slate-600">Requested {formatDate(pendingPlan.createdAt)}. The plan opens once our team confirms your payment.</p>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-950">No active plan</p>
                  <p className="mt-2 text-sm leading-6 text-slate-600">A plan opens the worker search for one year, from {formatPKR(PLANS.EMPLOYER_BASIC.price)}.</p>
                  <Link href="/pricing" className={`${buttonClass.primary} mt-4 w-full`}>Compare plans</Link>
                </>
              )}
            </div>
          </DashboardSection>

          <DashboardSection title="Contact-unlock fees" description="Charged once per worker, separate from your plan">
            <dl className="divide-y divide-line text-sm">
              <div className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6"><dt className="text-slate-700">{hireTypeLabels.DAILY_WAGE.worker}</dt><dd className="font-semibold tabular-nums text-slate-950">{formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_BASIC).fees.DAILY_WAGE)}</dd></div>
              <div className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6"><dt className="text-slate-700">{hireTypeLabels.SALARIED.worker}</dt><dd className="font-semibold tabular-nums text-slate-950">{access && !access.workTypes.includes("SALARIED") ? <span className="font-normal text-slate-500">Pro or Business plan</span> : formatPKR((access ?? EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH).fees.SALARIED)}</dd></div>
            </dl>
            <p className="border-t border-line px-5 py-3 text-[13px] leading-5 text-slate-500 sm:px-6">A salaried hiring includes two free replacements. Wages are agreed between you and the worker.</p>
          </DashboardSection>

          <DashboardSection title="Shortlist and alerts">
            <ul className="divide-y divide-line">
              {([["/saved", "bookmark", "Saved workers", savedWorkers], ["/saved-searches", "search", "Saved searches", savedSearches], ["/notifications", "bell", "Unread notifications", unread]] as [string, IconName, string, number][]).map(([href, icon, label, count]) => (
                <li key={href}><Link href={href} className="flex items-center gap-3 px-5 py-3 text-sm text-slate-700 hover:bg-surface-muted sm:px-6"><Icon name={icon} className="text-slate-500" /><span className="flex-1">{label}</span><span className="font-semibold tabular-nums text-slate-950">{count.toLocaleString()}</span></Link></li>
              ))}
              <li className="flex items-center justify-between gap-3 px-5 py-3 text-sm sm:px-6">
                <span className="flex items-center gap-3 text-slate-700"><Icon name="shield" className="text-slate-500" />Business check</span>
                {employerProfile?.verified ? <Badge tone="green">Checked by our team</Badge> : <Link href="/verification" className={linkClass}>Request a check</Link>}
              </li>
            </ul>
          </DashboardSection>
        </div>
      </div>
    </main>
  );
}
