import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { removeJob } from "@/app/actions/admin";
import { applyToJob, closeJob } from "@/app/actions/jobs";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { QuestionSummary, ScreeningFields } from "@/components/screening";
import { Badge, Card, Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { FREE_APPLICATION_LIMIT } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getCandidateApplicationAllowance, isJobAcceptingApplications } from "@/lib/entitlements";
import { applicationStatusGuidance, applicationStatusMeta, employmentLabels, formatDate, formatSalary, jobStatusMeta, workplaceLabels } from "@/lib/format";
import { getReusableApplicationContent } from "@/lib/services/applications";
import { getCvSummary } from "@/lib/services/cv";
import { matchSkills, searchableText } from "@/lib/matching";
import { listCandidateDocuments } from "@/lib/services/documents";
import { CANDIDATE_QUESTION_SELECT } from "@/lib/services/screening";

export async function generateMetadata(props: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const job = await prisma.job.findUnique({ where: { id }, select: { title: true, status: true, employer: { select: { status: true } } } });
  // Removed listings and listings of suspended employers do not reveal their title.
  return { title: job && job.status !== "ARCHIVED" && job.employer.status === "ACTIVE" ? job.title : "Job" };
}

const PIPELINE_STATUSES = ["SUBMITTED", "REVIEWING", "SHORTLISTED", "HIRED", "REJECTED"] as const;

/** What the owner sees on the job page: counts per status and the five newest applicants. The full list lives on /applications. */
async function getApplicantSummary(jobId: string) {
  const [recent, groups] = await Promise.all([
    prisma.jobApplication.findMany({
      where: { jobId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 5,
      select: {
        id: true,
        status: true,
        createdAt: true,
        employerRating: true,
        candidate: { select: { fullName: true, candidateProfile: { select: { headline: true } } } },
      },
    }),
    prisma.jobApplication.groupBy({ by: ["status"], where: { jobId }, _count: { _all: true } }),
  ]);
  const counts: Record<string, number> = {};
  for (const group of groups) counts[group.status] = group._count._all;
  return { recent, counts };
}

const notices: Record<string, string> = {
  published: "Your job is live. It will accept applications for 30 days unless you close it sooner.",
  updated: "Job listing updated.",
};

export default async function JobDetailPage(props: PageProps<"/jobs/[id]">) {
  const { id } = await props.params;
  const { notice, reuse } = await props.searchParams;
  const [user, job] = await Promise.all([
    getCurrentUser(),
    prisma.job.findUnique({
      where: { id },
      include: {
        employer: { select: { id: true, fullName: true, status: true, employerProfile: true } },
        _count: { select: { applications: true } },
      },
    }),
  ]);
  if (!job) notFound();

  const now = new Date();
  const isOwner = user?.userType === "EMPLOYER" && user.id === job.employerId;
  const isCandidate = user?.userType === "CANDIDATE";
  const isAdmin = user?.userType === "ADMIN";
  const [applicantSummary, myApplication, allowance, invitation, myCv, managedQuestions, candidateQuestions, myDocuments, myProfile] = await Promise.all([
    isOwner ? getApplicantSummary(job.id) : null,
    isCandidate
      ? prisma.jobApplication.findUnique({
          where: { jobId_candidateId: { jobId: job.id, candidateId: user.id } },
          select: { id: true, createdAt: true, updatedAt: true, status: true },
        })
      : null,
    isCandidate ? getCandidateApplicationAllowance(prisma, user.id, now) : null,
    isCandidate
      ? prisma.jobInvitation.findUnique({
          where: { jobId_candidateId: { jobId: job.id, candidateId: user.id } },
          select: { message: true, createdAt: true },
        })
      : null,
    isCandidate ? getCvSummary(user.id) : null,
    // The owner and administrators see the questions with their knockout rules...
    isOwner || isAdmin
      ? prisma.jobQuestion.findMany({
          where: { jobId: job.id },
          orderBy: { position: "asc" },
          select: { type: true, prompt: true, required: true, options: true, knockoutAction: true, acceptedAnswers: true },
        })
      : null,
    // ...candidates get the questions only, so the rules never reach the browser.
    isCandidate
      ? prisma.jobQuestion.findMany({ where: { jobId: job.id }, orderBy: { position: "asc" }, select: CANDIDATE_QUESTION_SELECT })
      : [],
    isCandidate ? listCandidateDocuments(user.id) : [],
    isCandidate ? prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { skills: true } }) : null,
  ]);
  // Which of the candidate's own profile skills the listing mentions. Shown only to them.
  const mySkillMatches = myProfile?.skills.length ? matchSkills(myProfile.skills, searchableText(job.title, job.description, job.requirements)) : null;

  // Listings removed by an administrator, or whose employer is suspended, are hidden from
  // everyone except the owner, administrators and candidates who already applied.
  const hidden = job.status === "ARCHIVED" || job.employer.status !== "ACTIVE";
  if (hidden && !isOwner && !isAdmin && !myApplication) notFound();

  const open = !hidden && isJobAcceptingApplications(job, now);
  const status = jobStatusMeta(job, now);
  const salary = formatSalary(job.salaryMin, job.salaryMax, " per month") ?? "Not disclosed";
  const company = job.employer.employerProfile?.companyName ?? job.employer.fullName;
  const noticeText = typeof notice === "string" && isOwner ? notices[notice] : undefined;
  // "Start from my last application" reloads the page with ?reuse=1 and pre-fills the form.
  const reusable = isCandidate && !myApplication && reuse === "1" ? await getReusableApplicationContent(user.id, candidateQuestions) : null;
  const hasEarlierApplications = isCandidate && !myApplication ? (await prisma.jobApplication.count({ where: { candidateId: user.id } })) > 0 : false;

  // The apply card. With screening questions the form is too long for the sidebar, so it
  // moves into the main column and the sidebar links to it.
  const applyInMain = Boolean(isCandidate && allowance?.canApply && !myApplication && open && candidateQuestions.length);
  const candidatePanel = isCandidate && allowance ? (
    <Card id="apply">
      {myApplication ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-brand-strong">You applied on {formatDate(myApplication.createdAt)}.</p>
            <Badge tone={applicationStatusMeta[myApplication.status].tone}>{applicationStatusMeta[myApplication.status].label}</Badge>
          </div>
          <p className="mt-2 text-xs text-slate-500">Last updated {formatDate(myApplication.updatedAt)}</p>
          <p className="mt-3 text-sm leading-6 text-slate-600">{applicationStatusGuidance[myApplication.status]}</p>
          <Link href="/applications" className="mt-3 inline-flex text-sm font-semibold text-brand hover:underline">View my applications →</Link>
        </div>
      ) : !open ? (
        <p className="font-medium text-slate-700">This job is no longer accepting applications.</p>
      ) : !allowance.canApply ? (
        <Notice tone="warning" title="Monthly application limit reached">
          You have used your {FREE_APPLICATION_LIMIT} free applications this month. Your allowance resets on {formatDate(allowance.resetsAt)}, or upgrade to Candidate Pro for unlimited applications.
          <Link href="/pricing" className={`${buttonClass.primary} mt-3`}>Explore Candidate Pro</Link>
        </Notice>
      ) : (
        <>
          {invitation ? (
            <Notice tone="success" title={`${company} invited you to apply`} className="mb-4">
              {invitation.message ? <span className="whitespace-pre-line">{invitation.message}</span> : `Invited on ${formatDate(invitation.createdAt)}.`}
            </Notice>
          ) : null}
          <h2 className="text-lg font-bold tracking-tight text-slate-950">Apply for this job</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {allowance.isPro
              ? "Candidate Pro: unlimited applications."
              : `${allowance.remaining} of ${FREE_APPLICATION_LIMIT} free applications left this month.`}
          </p>
          {reusable ? (
            <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-brand-strong">Filled in from your earlier applications. Check every answer before you submit.</p>
          ) : hasEarlierApplications ? (
            <Link href={`/jobs/${job.id}?reuse=1#apply`} className="mt-3 inline-flex min-h-9 items-center text-sm font-semibold text-brand hover:underline">Start from my last application →</Link>
          ) : null}
          <ActionForm key={reusable ? "reused" : "blank"} action={applyToJob} className="mt-4 space-y-4" resetOnSuccess>
            <input type="hidden" name="jobId" value={job.id} />
            <Field label="Cover letter" hint="Optional. Briefly explain why you are a good fit (up to 3,000 characters).">
              <textarea name="coverLetter" rows={6} maxLength={3000} defaultValue={reusable?.coverLetter} className={inputClass} />
            </Field>
            <ScreeningFields questions={candidateQuestions} defaults={reusable?.answers} />
            {myCv ? (
              <label className="flex items-start gap-3 rounded-lg border border-line bg-surface-muted p-3 text-sm leading-6 text-slate-700">
                <input type="checkbox" name="includeCv" defaultChecked className="mt-1 accent-emerald-600" />
                <span><strong className="block text-slate-900">Include my CV</strong><span className="break-all">{myCv.fileName}</span></span>
              </label>
            ) : (
              <p className="text-sm leading-6 text-slate-600">
                No CV on your profile yet. <Link href="/profile#cv" className="font-semibold text-brand hover:underline">Add a PDF</Link> to include it with applications.
              </p>
            )}
            {myDocuments.length ? (
              <fieldset>
                <legend className="mb-1.5 block text-sm font-medium text-slate-800">Attach other documents</legend>
                <div className="space-y-1.5">
                  {myDocuments.map((document) => (
                    <label key={document.id} className="flex items-start gap-2.5 text-sm leading-6 text-slate-700">
                      <input type="checkbox" name="documentIds" value={document.id} className="mt-1.5 accent-emerald-600" />
                      <span className="break-words">{document.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <p className="text-xs leading-5 text-slate-500">
              {company} will see your name, email, city, career profile and cover letter{candidateQuestions.length ? ", your answers to their questions" : ""}{myCv ? ", and your CV if you include it" : ""}{myDocuments.length ? ", plus any documents you attach" : ""}. Your phone number is not shared unless it is written in your CV.
            </p>
            <SubmitButton className="w-full" pendingLabel="Submitting…">Submit application</SubmitButton>
          </ActionForm>
        </>
      )}
    </Card>
  ) : null;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href={isOwner ? "/jobs/manage" : "/jobs"} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">
        ← {isOwner ? "Manage jobs" : "Browse jobs"}
      </Link>
      {noticeText ? <Notice tone="success" className="mt-4">{noticeText}</Notice> : null}
      {job.status === "ARCHIVED" && (isOwner || isAdmin) ? (
        <Notice tone="error" title="This listing was removed by our team" className="mt-4">
          Reason: {job.removedReason ?? "It did not meet our listing rules."} It is no longer visible to candidates and cannot be edited or reopened.
        </Notice>
      ) : null}
      {isAdmin && job.employer.status !== "ACTIVE" ? (
        <Notice tone="warning" className="mt-4">The employer account is {job.employer.status.toLowerCase()}, so this listing is hidden from the public.</Notice>
      ) : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Badge tone={status.tone}>{open ? "Accepting applications" : status.label}</Badge>
              <span className="text-sm text-slate-500">Posted {formatDate(job.createdAt)}</span>
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{job.title}</h1>
            <p className="mt-2 text-lg font-semibold text-slate-800">{company}</p>
            <div className="mt-5 flex flex-wrap gap-2 text-sm text-slate-600">
              {[job.city, workplaceLabels[job.workplaceType], employmentLabels[job.employmentType], job.category].map((tag) => (
                <span key={tag} className="rounded-full bg-surface-sunken px-3 py-1.5 text-xs font-medium">{tag}</span>
              ))}
            </div>
            <dl className="mt-6 grid gap-4 rounded-lg border border-surface-sunken bg-surface-muted p-4 sm:grid-cols-3">
              <div><dt className="text-xs uppercase tracking-wide text-slate-500">Monthly salary</dt><dd className="mt-1 font-semibold">{salary}</dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-slate-500">Applications</dt><dd className="mt-1 font-semibold">{job._count.applications}</dd></div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">{open ? "Closes" : "Status"}</dt>
                <dd className="mt-1 font-semibold">{open ? formatDate(job.expiresAt) : status.label}</dd>
              </div>
            </dl>
            {mySkillMatches && !hidden ? (
              <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm leading-6 text-brand-strong">
                {mySkillMatches.length
                  ? <><strong>This listing mentions {mySkillMatches.length} of your {myProfile?.skills.length} profile skills:</strong> {mySkillMatches.join(", ")}.</>
                  : "This listing does not mention any of the skills on your profile. Read the requirements closely before you apply."}
              </p>
            ) : null}
            <section className="mt-8">
              <h2 className="text-lg font-bold">About the role</h2>
              <p className="mt-3 whitespace-pre-line leading-7 text-slate-700">{job.description}</p>
            </section>
            {job.requirements ? (
              <section className="mt-8">
                <h2 className="text-lg font-bold">Requirements</h2>
                <p className="mt-3 whitespace-pre-line leading-7 text-slate-700">{job.requirements}</p>
              </section>
            ) : null}
            {managedQuestions?.length ? (
              <section className="mt-8">
                <h2 className="text-lg font-bold">Screening questions</h2>
                <p className="mb-3 mt-1 text-sm text-slate-500">
                  {isOwner ? "Candidates answer these when they apply. Only you can see the knockout rules." : "Shown to administrators for moderation. Candidates do not see the knockout rules."}
                </p>
                <QuestionSummary questions={managedQuestions} />
              </section>
            ) : null}
            {isOwner ? (
              <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
                {job.status !== "ARCHIVED" ? <Link href={`/jobs/${job.id}/edit`} className={buttonClass.secondary}>Edit listing</Link> : null}
                {job.status === "OPEN" ? (
                  <ActionForm action={closeJob}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <ConfirmSubmitButton
                      title="Close this job listing?"
                      message="Candidates will no longer be able to apply. Existing applications stay available for review. This cannot be undone."
                      confirmLabel="Close listing"
                    >
                      Close listing
                    </ConfirmSubmitButton>
                  </ActionForm>
                ) : null}
              </div>
            ) : null}
          </Card>

          {applyInMain ? candidatePanel : null}

          {applicantSummary ? (
            <section className="overflow-hidden rounded-xl border border-line bg-white shadow-card shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold">Applicants ({job._count.applications})</h2>
                  <p className="mt-1 text-sm text-slate-500">The five most recent. Review, rate and update everyone from the applicants page.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {job.status !== "ARCHIVED" ? <Link href={`/candidates?job=${job.id}`} className="text-sm font-semibold text-brand hover:underline">Find matching candidates</Link> : null}
                  {job._count.applications ? <Link href={`/applications?job=${job.id}`} className={buttonClass.primary}>View all applicants</Link> : null}
                </div>
              </div>
              {job._count.applications ? (
                <>
                  <dl className="flex flex-wrap gap-x-6 gap-y-3 border-b border-slate-100 px-5 py-4 sm:px-6">
                    {PIPELINE_STATUSES.map((value) => (
                      <div key={value}>
                        <dt className="text-xs text-slate-500">{value === "SUBMITTED" ? "New" : applicationStatusMeta[value].label}</dt>
                        <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                          <Link href={`/applications?job=${job.id}&status=${value}`} className="hover:text-brand hover:underline">{applicantSummary.counts[value] ?? 0}</Link>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="divide-y divide-slate-100">
                    {applicantSummary.recent.map((application) => (
                      <li key={application.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{application.candidate.fullName}</p>
                          <p className="mt-0.5 text-sm text-slate-600">{application.candidate.candidateProfile?.headline ?? "Candidate"}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Applied {formatDate(application.createdAt)}
                            {application.employerRating ? ` · rated ${application.employerRating} of 5` : ""}
                          </p>
                        </div>
                        <Badge tone={applicationStatusMeta[application.status].tone}>{applicationStatusMeta[application.status].label}</Badge>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="px-6 py-8 text-sm text-slate-600">No applications yet.</p>
              )}
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          <Card>
            <p className="text-sm font-medium text-slate-500">Employer</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{company}</p>
            {job.employer.employerProfile?.industry ? <p className="mt-1 text-sm text-slate-600">{job.employer.employerProfile.industry}</p> : null}
            {job.employer.employerProfile?.description ? <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{job.employer.employerProfile.description}</p> : null}
            {job.employer.employerProfile?.website ? (
              <a href={job.employer.employerProfile.website} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-flex text-sm font-semibold text-brand hover:underline">
                Company website ↗
              </a>
            ) : null}
          </Card>

          {applyInMain ? (
            <Card>
              <h2 className="text-lg font-bold tracking-tight text-slate-950">Apply for this job</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {company} asks {candidateQuestions.length === 1 ? "one screening question" : `${candidateQuestions.length} screening questions`} with the application.
              </p>
              <a href="#apply" className={`${buttonClass.primary} mt-4 w-full`}>Go to the application form</a>
            </Card>
          ) : candidatePanel ? (
            candidatePanel
          ) : isAdmin && job.status !== "ARCHIVED" ? (
            <Card className="border-rose-200">
              <h2 className="text-lg font-bold text-rose-900">Moderation</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Remove this listing if it breaks the listing rules. The employer is emailed the reason.</p>
              <ActionForm action={removeJob} className="mt-4 space-y-3">
                <input type="hidden" name="jobId" value={job.id} />
                <Field label="Reason for removal">
                  <textarea name="reason" rows={3} required minLength={5} maxLength={500} className={inputClass} placeholder="e.g. Asks candidates to pay a fee" />
                </Field>
                <ConfirmSubmitButton title="Remove this listing?" message="It will be hidden from candidates and can no longer be edited or reopened. This cannot be undone." confirmLabel="Remove listing">
                  Remove listing
                </ConfirmSubmitButton>
              </ActionForm>
            </Card>
          ) : !user && open ? (
            <Card>
              <h2 className="text-lg font-bold">Interested in this role?</h2>
              <p className="mt-2 text-sm text-slate-600">Create a free candidate account to apply and track your applications.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/signup?role=CANDIDATE" className={buttonClass.primary}>Join as a candidate</Link>
                <Link href={`/login?next=/jobs/${job.id}`} className={buttonClass.secondary}>Log in</Link>
              </div>
            </Card>
          ) : null}
        </aside>
      </div>
    </main>
  );
}
