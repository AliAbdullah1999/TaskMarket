import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AttentionList, DailyColumns, DashboardSection, InterviewList, PipelineBars, ProgressChecklist } from "@/components/dashboard";
import { LegacyAccountMigration } from "@/components/legacy-account-migration";
import { Badge, Card, EmptyState, PageHeader, StatTile, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FREE_APPLICATION_LIMIT, GROWTH_ACTIVE_JOB_LIMIT } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getCandidateApplicationAllowance, getEmployerJobAllowance, getMembershipOverview } from "@/lib/entitlements";
import { applicationStatusMeta, formatDate } from "@/lib/format";
import { PIPELINE_ORDER, TREND_DAYS, getCandidateDashboard, getEmployerDashboard } from "@/lib/services/dashboard";
import { getRecommendedJobs } from "@/lib/services/matching";

export const metadata: Metadata = { title: "Dashboard" };

const plural = (count: number, one: string, many = `${one}s`) => (count === 1 ? one : many);

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.userType === "ADMIN") redirect("/admin");
  if (user.userType !== "CANDIDATE" && user.userType !== "EMPLOYER") return <LegacyAccountMigration user={user} />;
  const now = new Date();

  if (user.userType === "CANDIDATE") {
    const [data, recent, allowance, membership, recommendedJobs] = await Promise.all([
      getCandidateDashboard(user.id, now),
      prisma.jobApplication.findMany({
        where: { candidateId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, status: true, createdAt: true, updatedAt: true, job: { select: { id: true, title: true, city: true, employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } } } } },
      }),
      getCandidateApplicationAllowance(prisma, user.id, now),
      getMembershipOverview(prisma, user.id, "CANDIDATE_PRO", now),
      getRecommendedJobs(user.id, now),
    ]);
    const { pipeline, interviews, profile } = data;
    const profileComplete = profile.done === profile.steps.length;
    const nextInterview = interviews.upcoming[0];

    return (
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
        <PageHeader
          eyebrow="Candidate workspace"
          title={`Good to see you, ${user.fullName.split(" ")[0]}`}
          description="Where your applications stand, what needs an answer, and roles that fit your profile."
          action={<Link href="/jobs" className={buttonClass.primary}>Explore jobs</Link>}
        />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="In progress" value={pipeline.open.toLocaleString()} hint={`${pipeline.total.toLocaleString()} ${plural(pipeline.total, "application")} in total`} />
          <StatTile label="Shortlisted" value={pipeline.counts.SHORTLISTED.toLocaleString()} hint={pipeline.counts.HIRED ? `${pipeline.counts.HIRED} hired` : "Employers who moved you forward"} />
          <StatTile
            label="Next interview"
            value={nextInterview?.scheduledAt ? formatDate(nextInterview.scheduledAt).replace(/ \d{4}$/, "") : "None"}
            hint={nextInterview ? `${nextInterview.withName} · ${interviews.upcoming.length} confirmed` : interviews.needAnswer.length ? "An invitation is waiting for your answer" : "Confirmed interviews appear here"}
          />
          <StatTile
            label="Applications this month"
            value={allowance.isPro ? String(allowance.used) : `${allowance.used} / ${FREE_APPLICATION_LIMIT}`}
            hint={allowance.isPro ? "Unlimited with Candidate Pro" : `Resets ${formatDate(allowance.resetsAt)}`}
          />
        </div>

        <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            <AttentionList
              emptyText="Nothing is waiting on you right now."
              items={[
                { key: "interviews", count: interviews.needAnswer.length, label: `Interview ${plural(interviews.needAnswer.length, "invitation")} to answer`, detail: "Accept a time, suggest others, or decline", href: interviews.needAnswer[0] ? `/applications/${interviews.needAnswer[0].applicationId}` : "/applications", tone: "urgent" },
                { key: "messages", count: data.unreadMessages, label: `Unread ${plural(data.unreadMessages, "message")} from employers`, detail: "Open the application to read and reply", href: "/applications" },
                { key: "invitations", count: data.openInvitations, label: `${plural(data.openInvitations, "Invitation")} to apply`, detail: "Employers who found your profile and invited you", href: "/applications" },
                { key: "profile", count: profileComplete ? 0 : profile.steps.length - profile.done, label: `Profile ${plural(profile.steps.length - profile.done, "step")} left`, detail: "A complete profile gets better job matches", href: "/profile" },
              ]}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              <DashboardSection title="Your applications by status" href="/applications" cta="View all">
                {pipeline.total ? (
                  <PipelineBars counts={pipeline.counts} order={PIPELINE_ORDER} hrefFor={(status) => `/applications?status=${status}`} />
                ) : (
                  <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">You have not applied to anything yet. <Link href="/jobs" className="font-semibold text-brand hover:underline">Browse open roles</Link>.</p>
                )}
              </DashboardSection>
              <DashboardSection title="Interviews" description="Times are shown in Pakistan time.">
                <InterviewList items={[...interviews.needAnswer, ...interviews.upcoming, ...interviews.waitingOnOther].slice(0, 5)} emptyText="No interviews scheduled. Invitations from employers appear here." />
              </DashboardSection>
            </div>

            <DashboardSection title="Recommended for you" description="Open roles that fit your skills, headline and earlier applications." href="/jobs" cta="All jobs">
              {recommendedJobs.length === 0 ? (
                <p className="px-5 py-6 text-sm leading-6 text-slate-600 sm:px-6">
                  {profile.skills ? "No open roles match your profile right now. New listings are checked every time you visit." : <>Add your skills to <Link href="/profile" className="font-semibold text-brand hover:underline">your profile</Link> and we will suggest roles that fit.</>}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {recommendedJobs.map(({ job, matchedSkills }) => (
                    <li key={job.id} className="px-5 py-4 sm:px-6">
                      <Link href={`/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-brand">{job.title}</Link>
                      <p className="mt-1 text-sm text-slate-600">{job.employer.employerProfile?.companyName ?? job.employer.fullName} · {job.city} · {job.category}</p>
                      {matchedSkills.length ? (
                        <p className="mt-1 text-xs text-brand-strong">Matches {matchedSkills.length} of your skills: {matchedSkills.slice(0, 5).join(", ")}</p>
                      ) : (
                        <p className="mt-1 text-xs text-slate-500">Similar to roles you have looked for</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </DashboardSection>

            <DashboardSection title="Recent application activity" description="Latest updates on the roles you applied for." href="/applications" cta="All applications">
              {recent.length === 0 ? (
                <div className="p-5"><EmptyState title="Your next opportunity starts here" description="Search open roles and apply when you find a good fit." href="/jobs" cta="Explore jobs" /></div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {recent.map((application) => {
                    const meta = applicationStatusMeta[application.status];
                    return (
                      <li key={application.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
                        <div className="min-w-0">
                          <Link href={`/applications/${application.id}`} className="font-semibold text-slate-900 hover:text-brand">{application.job.title}</Link>
                          <p className="mt-1 text-sm text-slate-600">{application.job.employer.employerProfile?.companyName ?? application.job.employer.fullName} · {application.job.city}</p>
                          <p className="mt-1 text-xs text-slate-500">Applied {formatDate(application.createdAt)} · updated {formatDate(application.updatedAt)}</p>
                        </div>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashboardSection>
          </div>

          <aside className="space-y-5">
            <Card>
              <p className="text-sm font-semibold text-brand">Career profile</p>
              <h2 className="mt-1 text-lg font-bold text-slate-950">{profileComplete ? "Your profile is complete" : "Finish your profile"}</h2>
              <div className="mt-4"><ProgressChecklist steps={profile.steps} done={profile.done} /></div>
              <p className="mt-4 text-xs leading-5 text-slate-500">{profile.isPublic ? "Visible to employers with Employer Growth." : "Private: employers cannot find you in candidate search."}</p>
              <Link href="/profile" className="mt-3 inline-flex rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">{profileComplete ? "Manage profile" : "Complete profile"}</Link>
            </Card>
            <Card>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your plan</p>
                  <h2 className="mt-1 text-xl font-bold text-slate-950">{allowance.isPro ? "Candidate Pro" : "Candidate Free"}</h2>
                </div>
                <Badge tone={allowance.isPro ? "green" : membership.pending ? "amber" : "slate"}>{allowance.isPro ? "Active" : membership.pending ? "Request pending" : "Current"}</Badge>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {allowance.isPro
                  ? `Apply to as many roles as you like${membership.active?.currentPeriodEnd ? ` until ${formatDate(membership.active.currentPeriodEnd)}` : ""}.`
                  : `${allowance.remaining ?? 0} free ${plural(allowance.remaining ?? 0, "application")} remaining this month.`}
              </p>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-brand">
                <Link href="/pricing" className="hover:underline">{allowance.isPro ? "Manage membership" : "Explore Candidate Pro"} →</Link>
                <Link href="/billing" className="hover:underline">Billing →</Link>
              </div>
            </Card>
          </aside>
        </div>
      </main>
    );
  }

  const [profile, jobAllowance, data, recentApplicants, membership] = await Promise.all([
    prisma.employerProfile.findUnique({ where: { userId: user.id } }),
    getEmployerJobAllowance(prisma, user.id, now),
    getEmployerDashboard(user.id, now),
    prisma.jobApplication.findMany({
      where: { employerId: user.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, status: true, createdAt: true, employerRating: true, job: { select: { id: true, title: true } }, candidate: { select: { fullName: true, candidateProfile: { select: { headline: true } } } } },
    }),
    getMembershipOverview(prisma, user.id, "EMPLOYER_GROWTH", now),
  ]);
  const { pipeline, interviews } = data;
  const companyComplete = Boolean(profile?.companyName && profile.industry && profile.description);
  const change = data.last30 - data.previous30;
  const interviewItems = [...interviews.needAnswer, ...interviews.upcoming, ...interviews.waitingOnOther];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Hiring workspace"
        title={`Welcome, ${profile?.companyName ?? user.businessName ?? user.fullName}`}
        description="Who needs a decision, how your pipeline looks, and how your open roles are doing."
        action={jobAllowance.canPublish ? <Link href="/jobs/new" className={buttonClass.primary}>Post a job</Link> : null}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Needs review" value={pipeline.counts.SUBMITTED.toLocaleString()} hint="New applicants you have not looked at" />
        <StatTile label="In your pipeline" value={pipeline.open.toLocaleString()} hint={`${pipeline.counts.SHORTLISTED} shortlisted · ${pipeline.counts.HIRED} hired`} />
        <StatTile
          label="Applications, last 30 days"
          value={data.last30.toLocaleString()}
          hint={!data.previous30 && !data.last30 ? "No applications yet" : change === 0 ? `Same as the 30 days before (${data.previous30})` : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} on the 30 days before (${data.previous30})`}
        />
        <StatTile label="Active jobs" value={`${jobAllowance.active} / ${jobAllowance.limit}`} hint={jobAllowance.isGrowth ? "Employer Growth" : `Free plan · Growth allows ${GROWTH_ACTIVE_JOB_LIMIT}`} />
      </div>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <AttentionList
            emptyText="You are up to date. New applicants and messages will show here."
            items={[
              { key: "review", count: pipeline.counts.SUBMITTED, label: `New ${plural(pipeline.counts.SUBMITTED, "applicant")} to review`, detail: "Not yet moved to review, shortlisted or declined", href: "/applications?status=SUBMITTED", tone: "urgent" },
              { key: "messages", count: data.unreadMessages, label: `Unread ${plural(data.unreadMessages, "message")} from candidates`, detail: "Open the applicant to read and reply", href: "/applications" },
              { key: "interviews", count: interviews.needAnswer.length, label: `Interview ${plural(interviews.needAnswer.length, "time")} to confirm`, detail: "A candidate suggested other times", href: interviews.needAnswer[0] ? `/applications/${interviews.needAnswer[0].applicationId}` : "/applications" },
              { key: "expiring", count: data.expiringSoon.length, label: `${plural(data.expiringSoon.length, "Job")} closing within 7 days`, detail: data.expiringSoon.map((job) => job.title).slice(0, 2).join(", "), href: "/jobs/manage" },
              { key: "company", count: companyComplete ? 0 : 1, label: "Company profile incomplete", detail: "Add your industry and an introduction so candidates know who is hiring", href: "/profile" },
            ]}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <DashboardSection title="Applicants by status" description="Across all your jobs." href="/applications" cta="View all">
              {pipeline.total ? (
                <PipelineBars counts={pipeline.counts} order={PIPELINE_ORDER} hrefFor={(status) => `/applications?status=${status}`} labelFor={(status) => (status === "SUBMITTED" ? "New" : applicationStatusMeta[status].label)} />
              ) : (
                <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">Applicants appear here as candidates apply to your open roles.</p>
              )}
            </DashboardSection>
            <DashboardSection title="Applications per day" description={`${data.trendTotal} in the last ${TREND_DAYS} days.`}>
              {data.trendTotal ? <DailyColumns days={data.trend} unit="applications" /> : <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">No applications in the last {TREND_DAYS} days.</p>}
            </DashboardSection>
          </div>

          <DashboardSection title="Open jobs" description="Soonest to close first." href="/jobs/manage" cta="Manage jobs">
            {data.jobs.length === 0 ? (
              <div className="p-5"><EmptyState title="No open jobs" description="Publish a role to reach candidates and receive applications." href="/jobs/new" cta="Create a job listing" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 sm:px-6">Job</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Applicants</th>
                      <th scope="col" className="px-3 py-2.5 text-right">New</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Shortlisted</th>
                      <th scope="col" className="px-5 py-2.5 text-right sm:px-6">Closes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.jobs.map((job) => (
                      <tr key={job.id}>
                        <td className="px-5 py-3 sm:px-6">
                          <Link href={`/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-brand">{job.title}</Link>
                          <span className="block text-xs text-slate-500">{job.city}</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums"><Link href={`/applications?job=${job.id}`} className="hover:text-brand hover:underline">{job.applicants}</Link></td>
                        <td className="px-3 py-3 text-right tabular-nums">{job.unreviewed ? <Link href={`/applications?job=${job.id}&status=SUBMITTED`} className="font-semibold text-rose-700 hover:underline">{job.unreviewed}</Link> : <span className="text-slate-400">0</span>}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{job.shortlisted || <span className="text-slate-400">0</span>}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs sm:px-6">
                          {job.daysLeft === null ? "No end date" : <span className={job.expiringSoon ? "font-semibold text-amber-800" : "text-slate-600"}>{job.daysLeft === 0 ? "Today" : `${job.daysLeft} ${plural(job.daysLeft, "day")}`}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DashboardSection>

          <DashboardSection title="Recent applicants" description="The newest candidates to apply to your jobs." href="/applications" cta="All applicants">
            {recentApplicants.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">Applicants will appear here as candidates apply to your open roles.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentApplicants.map((application) => {
                  const meta = applicationStatusMeta[application.status];
                  return (
                    <li key={application.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
                      <div className="min-w-0">
                        <Link href={`/applications/${application.id}`} className="font-semibold text-slate-900 hover:text-brand">{application.candidate.fullName}</Link>
                        <p className="mt-1 text-sm text-slate-600">{application.candidate.candidateProfile?.headline ?? "Candidate"}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {application.job.title} · {formatDate(application.createdAt)}
                          {application.employerRating ? ` · rated ${application.employerRating} of 5` : ""}
                        </p>
                      </div>
                      <Badge tone={meta.tone}>{application.status === "SUBMITTED" ? "New" : meta.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </DashboardSection>
        </div>

        <aside className="space-y-5">
          <DashboardSection title="Interviews" description="Pakistan time.">
            <InterviewList items={interviewItems.slice(0, 5)} emptyText="No interviews scheduled. Propose one from an applicant's page." />
          </DashboardSection>
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your plan</p>
                <h2 className="mt-1 text-xl font-bold text-slate-950">{jobAllowance.isGrowth ? "Employer Growth" : "Employer Free"}</h2>
              </div>
              <Badge tone={jobAllowance.isGrowth ? "green" : membership.pending ? "amber" : "slate"}>{jobAllowance.isGrowth ? "Active" : membership.pending ? "Request pending" : "Current"}</Badge>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {jobAllowance.isGrowth && membership.active?.currentPeriodEnd
                ? `Active until ${formatDate(membership.active.currentPeriodEnd)}. Renew before then to keep candidate search and bulk updates.`
                : `Growth adds up to ${GROWTH_ACTIVE_JOB_LIMIT} active jobs, candidate search, automatic screening and bulk updates.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-brand">
              <Link href="/pricing" className="hover:underline">{jobAllowance.isGrowth ? "Manage membership" : "View Employer Growth"} →</Link>
              <Link href="/billing" className="hover:underline">Billing →</Link>
            </div>
          </Card>
          <Card>
            <p className="text-sm font-semibold text-slate-950">Shortcuts</p>
            <nav aria-label="Hiring shortcuts" className="mt-3 grid gap-2">
              {[
                { href: "/jobs/new", label: "Post a job" },
                { href: "/candidates", label: "Search candidates" },
                { href: "/profile", label: "Company profile" },
              ].map((item) => (
                <Link key={item.href} href={item.href} className="rounded-lg bg-surface-muted px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50">{item.label} →</Link>
              ))}
            </nav>
          </Card>
        </aside>
      </div>
    </main>
  );
}
