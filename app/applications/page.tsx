import type { Metadata } from "next";
import type { ApplicationStatus, Prisma } from "@prisma/client";
import Link from "next/link";
import { bulkUpdateStatus } from "@/app/actions/applicants";
import { withdrawMyApplication } from "@/app/actions/jobs";
import { ActionForm, ConfirmSubmitButton } from "@/components/action-form";
import { APPLICANT_SELECT, ApplicantList } from "@/components/applicant-list";
import { Pagination, pageParam, paginate } from "@/components/pagination";
import { AnswerList } from "@/components/screening";
import { SelectAll } from "@/components/select-all";
import { Badge, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { FREE_APPLICATION_LIMIT, PAGE_SIZE } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { canUseAdvancedReview, getCandidateApplicationAllowance } from "@/lib/entitlements";
import { applicationStatusGuidance, applicationStatusMeta, formatDate, jobStatusMeta } from "@/lib/format";
import { YES_NO_ANSWERS } from "@/lib/screening-rules";
import {
  APPLIED_WITHIN_DAYS,
  applicantOrderBy,
  applicantSearchParams,
  applicantSearchWhere,
  applicantStatusCounts,
  parseApplicantSearch,
} from "@/lib/services/applicant-review";
import { OPEN_APPLICATION_STATUSES } from "@/lib/services/applications";
import { getThreadSummaries } from "@/lib/services/messages";
import { getOpenInvitationsForCandidate } from "@/lib/services/invitations";

export const metadata: Metadata = { title: "Applications" };

const STATUS_FILTERS: { value: ApplicationStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "SUBMITTED", label: "New" },
  { value: "REVIEWING", label: "Under review" },
  { value: "SHORTLISTED", label: "Shortlisted" },
  { value: "HIRED", label: "Hired" },
  { value: "REJECTED", label: "Not selected" },
];

const BULK_FORM_ID = "bulk-applicants";

/** Status tabs. With `counts` (the employer's pipeline) each tab shows how many applications it holds. */
function StatusFilter({
  current,
  extra,
  counts,
  total,
  withdrawn = false,
}: {
  current: string;
  extra: Record<string, string>;
  counts?: Record<string, number>;
  total?: number;
  /** Candidates can also filter to applications they withdrew. */
  withdrawn?: boolean;
}) {
  const items = withdrawn ? [...STATUS_FILTERS, { value: "WITHDRAWN" as const, label: "Withdrawn" }] : STATUS_FILTERS;
  return (
    <nav aria-label="Filter by status" className="mb-5 flex flex-wrap gap-2">
      {items.map((item) => {
        const query = new URLSearchParams({ ...extra, ...(item.value ? { status: item.value } : {}) }).toString();
        const count = counts ? (item.value ? (counts[item.value] ?? 0) : (total ?? 0)) : null;
        return (
          <Link
            key={item.value}
            href={query ? `/applications?${query}` : "/applications"}
            aria-current={current === item.value ? "page" : undefined}
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 aria-[current=page]:border-brand aria-[current=page]:bg-emerald-50 aria-[current=page]:text-brand-strong"
          >
            {item.label}
            {count !== null ? <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">{count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export default async function ApplicationsPage(props: PageProps<"/applications">) {
  const user = await requireUser(["CANDIDATE", "EMPLOYER"]);
  const params = await props.searchParams;
  const status = params.status === "WITHDRAWN" ? "WITHDRAWN" : STATUS_FILTERS.find((item) => item.value && item.value === params.status)?.value || "";
  const requestedPage = pageParam(params.page);

  if (user.userType === "EMPLOYER") {
    const now = new Date();
    const [advanced, jobs] = await Promise.all([
      canUseAdvancedReview(prisma, user.id, now),
      prisma.job.findMany({ where: { employerId: user.id }, select: { id: true, title: true }, orderBy: { createdAt: "desc" } }),
    ]);
    const parsed = parseApplicantSearch(params, { advanced });
    // A job id that is not one of this employer's is ignored, along with any answer filter tied to it.
    const ownJob = jobs.some((job) => job.id === parsed.jobId);
    const search = ownJob ? parsed : { ...parsed, jobId: "", questionId: "", answer: "" };
    const where = applicantSearchWhere(user.id, search, now);
    const [total, pipeline, questions] = await Promise.all([
      prisma.jobApplication.count({ where }),
      applicantStatusCounts(user.id, search, now),
      advanced && search.jobId
        ? prisma.jobQuestion.findMany({
            where: { jobId: search.jobId, type: { in: ["YES_NO", "SINGLE_CHOICE", "MULTIPLE_CHOICE"] } },
            orderBy: { position: "asc" },
            select: { id: true, type: true, prompt: true, options: true },
          })
        : [],
    ]);
    const { page, pageCount, skip, take } = paginate(total, requestedPage, PAGE_SIZE);
    const applications = await prisma.jobApplication.findMany({ where, orderBy: applicantOrderBy(search.sort), skip, take, select: APPLICANT_SELECT });
    const threads = await getThreadSummaries(user.id, applications.map((application) => application.id));
    const query = applicantSearchParams(search);
    const queryWithoutStatus = applicantSearchParams({ ...search, status: "" });
    const filtered = Object.keys(query).length > 0;
    const canBulk = advanced && applications.some((application) => OPEN_APPLICATION_STATUSES.includes(application.status));
    const selectClass = "min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm";

    return (
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
        <PageHeader eyebrow="Hiring workspace" title="Applications" description="Every application to your job listings. Rate applicants, keep private notes, and move them through your pipeline." />
        <form className="mb-5 rounded-xl border border-line bg-white shadow-card p-4 shadow-xs sm:p-5">
          {search.status ? <input type="hidden" name="status" value={search.status} /> : null}
          <div className="flex flex-wrap items-end gap-3">
            {jobs.length > 1 ? (
              <label className="block text-xs font-semibold text-slate-600">
                Job
                <select name="job" defaultValue={search.jobId} className={`${selectClass} mt-1 block max-w-64`}>
                  <option value="">All jobs</option>
                  {jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
                </select>
              </label>
            ) : search.jobId ? (
              <input type="hidden" name="job" value={search.jobId} />
            ) : null}
            <label className="block text-xs font-semibold text-slate-600">
              Applied
              <select name="applied" defaultValue={search.appliedWithinDays ?? ""} className={`${selectClass} mt-1 block`}>
                <option value="">Any time</option>
                {APPLIED_WITHIN_DAYS.map((days) => <option key={days} value={days}>Last {days} days</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Sort by
              <select name="sort" defaultValue={search.sort} className={`${selectClass} mt-1 block`}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="rating" disabled={!advanced}>Highest rated{advanced ? "" : " (Growth)"}</option>
                <option value="experience" disabled={!advanced}>Most experience{advanced ? "" : " (Growth)"}</option>
              </select>
            </label>
            {advanced ? (
              <>
                <label className="block text-xs font-semibold text-slate-600">
                  Skill
                  <input name="skill" defaultValue={search.skill} maxLength={40} placeholder="e.g. Excel" className={`${selectClass} mt-1 block w-36`} />
                </label>
                <label className="block text-xs font-semibold text-slate-600">
                  Min. years
                  <input name="exp" type="number" min="1" max="60" step="1" inputMode="numeric" defaultValue={search.minExperience ?? ""} className={`${selectClass} mt-1 block w-24`} />
                </label>
                <label className="block text-xs font-semibold text-slate-600">
                  Min. rating
                  <select name="rating" defaultValue={search.minRating ?? ""} className={`${selectClass} mt-1 block`}>
                    <option value="">Any</option>
                    {[5, 4, 3, 2, 1].map((stars) => <option key={stars} value={stars}>{stars === 5 ? "5 stars" : `${stars}+ stars`}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-600">
                  Screening
                  <select name="screening" defaultValue={search.screening} className={`${selectClass} mt-1 block`}>
                    <option value="">Any</option>
                    <option value="PASSED">Passed</option>
                    <option value="FLAGGED">Flagged</option>
                    <option value="SCREENED_OUT">Screened out</option>
                  </select>
                </label>
                {questions.length ? (
                  <label className="block text-xs font-semibold text-slate-600">
                    Screening answer
                    <select name="answer" defaultValue={search.questionId ? `${search.questionId}:${search.answer}` : ""} className={`${selectClass} mt-1 block max-w-64`}>
                      <option value="">Any answer</option>
                      {questions.map((question) => (
                        <optgroup key={question.id} label={question.prompt}>
                          {(question.type === "YES_NO" ? YES_NO_ANSWERS : question.options).map((option) => (
                            <option key={option} value={`${question.id}:${option}`}>{option}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            ) : null}
            <button type="submit" className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">Apply filters</button>
            {filtered ? <Link href="/applications" className="inline-flex min-h-10 items-center text-sm font-semibold text-brand hover:underline">Clear all</Link> : null}
          </div>
          {advanced ? (
            search.jobId || jobs.length <= 1 ? null : <p className="mt-3 text-xs text-slate-500">Choose a job to filter by its screening answers.</p>
          ) : (
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Filter by skills, experience, rating and screening answers, and update applicants in bulk, with{" "}
              <Link href="/pricing" className="font-semibold text-brand hover:underline">Employer Growth</Link>.
            </p>
          )}
        </form>
        <StatusFilter current={search.status} extra={queryWithoutStatus} counts={pipeline.counts} total={pipeline.total} />
        <section className="overflow-hidden rounded-xl border border-line bg-white shadow-card shadow-xs">
          {canBulk ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-100 bg-surface-muted px-5 py-3 sm:px-6">
              <SelectAll formId={BULK_FORM_ID} name="applicationIds" label="Select all on this page" />
              <ActionForm id={BULK_FORM_ID} action={bulkUpdateStatus} className="flex flex-wrap items-center gap-2">
                <label htmlFor="bulk-status" className="text-sm font-medium text-slate-700">Move selected to</label>
                <select id="bulk-status" name="status" defaultValue="REVIEWING" className={selectClass}>
                  <option value="REVIEWING">Under review</option>
                  <option value="SHORTLISTED">Shortlisted</option>
                  <option value="REJECTED">Not selected</option>
                </select>
                <ConfirmSubmitButton
                  variant="primary"
                  title="Update the selected applicants?"
                  message="Each selected candidate is emailed about the change. Not selected is a final decision and cannot be undone."
                  confirmLabel="Update selected"
                >
                  Update selected
                </ConfirmSubmitButton>
              </ActionForm>
            </div>
          ) : null}
          {applications.length ? (
            <ApplicantList applications={applications} showJob={!search.jobId} bulkFormId={canBulk ? BULK_FORM_ID : undefined} threads={threads} />
          ) : (
            <div className="p-5">
              <EmptyState
                title={filtered ? "No applications in this view" : "No applications yet"}
                description={filtered ? "Try removing a filter." : "Applications will appear here as candidates apply to your open roles."}
                href={jobs.length ? undefined : "/jobs/new"}
                cta={jobs.length ? undefined : "Post a job"}
              />
            </div>
          )}
        </section>
        <Pagination basePath="/applications" page={page} pageCount={pageCount} params={query} />
      </main>
    );
  }

  const where: Prisma.JobApplicationWhereInput = { candidateId: user.id, ...(status ? { status } : {}) };
  const [total, allowance, invitations] = await Promise.all([
    prisma.jobApplication.count({ where }),
    getCandidateApplicationAllowance(prisma, user.id),
    getOpenInvitationsForCandidate(user.id),
  ]);
  const { page, pageCount, skip, take } = paginate(total, requestedPage, PAGE_SIZE);
  const applications = await prisma.jobApplication.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    select: {
      id: true,
      status: true,
      coverLetter: true,
      cvShared: true,
      documents: { select: { document: { select: { id: true, label: true } } } },
      createdAt: true,
      updatedAt: true,
      // The candidate's own answers. Whether an answer hit a knockout rule is not selected.
      answers: { orderBy: { question: { position: "asc" } }, select: { text: true, choices: true, question: { select: { prompt: true } } } },
      job: {
        select: {
          id: true,
          title: true,
          city: true,
          status: true,
          expiresAt: true,
          employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } },
        },
      },
    },
  });

  const [threads, interviews] = await Promise.all([
    getThreadSummaries(user.id, applications.map((application) => application.id)),
    prisma.interview.findMany({
      where: { applicationId: { in: applications.map((application) => application.id) }, status: { in: ["PROPOSED", "CONFIRMED"] } },
      select: { applicationId: true, status: true, awaiting: true, scheduledAt: true },
    }),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Candidate workspace"
        title="My applications"
        description={allowance.isPro ? "Candidate Pro: unlimited applications." : `${allowance.used} of ${FREE_APPLICATION_LIMIT} free applications used this month. Resets ${formatDate(allowance.resetsAt)}.`}
        action={<Link href="/jobs" className={buttonClass.primary}>Browse jobs</Link>}
      />
      {invitations.length ? (
        <section aria-labelledby="invitations-heading" className="mb-8 overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50/60">
          <div className="border-b border-emerald-100 px-5 py-4 sm:px-6">
            <h2 id="invitations-heading" className="text-lg font-bold text-brand-strong">Invitations to apply ({invitations.length})</h2>
            <p className="mt-1 text-sm text-brand-strong">Employers who found your profile and want to hear from you.</p>
          </div>
          <ul className="divide-y divide-emerald-100">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{invitation.job.title}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {invitation.job.employer.employerProfile?.companyName ?? invitation.job.employer.fullName} · {invitation.job.city} · invited {formatDate(invitation.createdAt)}
                  </p>
                  {invitation.message ? <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">“{invitation.message}”</p> : null}
                </div>
                <Link href={`/jobs/${invitation.job.id}`} className={buttonClass.primary}>View job</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <StatusFilter current={status} extra={{}} withdrawn />
      {applications.length ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-line bg-white shadow-card shadow-xs">
          {applications.map((application) => {
            const meta = applicationStatusMeta[application.status];
            const jobStatus = jobStatusMeta(application.job);
            const changed = application.updatedAt.getTime() - application.createdAt.getTime() > 1000;
            const thread = threads[application.id];
            const interview = interviews.find((item) => item.applicationId === application.id);
            return (
              <li key={application.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
                <div className="min-w-0 flex-1">
                  <Link href={`/jobs/${application.job.id}`} className="font-semibold text-slate-900 hover:text-brand">{application.job.title}</Link>
                  <p className="mt-1 text-sm text-slate-600">
                    {application.job.employer.employerProfile?.companyName ?? application.job.employer.fullName} · {application.job.city}
                    {jobStatus.label !== "Open" ? ` · listing ${jobStatus.label.toLowerCase()}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Applied {formatDate(application.createdAt)}{changed ? ` · status updated ${formatDate(application.updatedAt)}` : ""}
                  </p>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{applicationStatusGuidance[application.status]}</p>
                  {interview ? (
                    <p className="mt-2 text-sm font-semibold text-brand-strong">
                      {interview.status === "CONFIRMED" && interview.scheduledAt
                        ? `Interview confirmed for ${formatDate(interview.scheduledAt, true)}.`
                        : interview.awaiting === "CANDIDATE"
                          ? "Interview invitation: choose a time."
                          : "Interview: waiting for the employer to answer your times."}
                    </p>
                  ) : null}
                  <p className="mt-1">
                    <Link href={`/applications/${application.id}`} className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand hover:underline">
                      Messages and interview
                      {thread?.unread ? <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">{thread.unread} new</span> : null}
                    </Link>
                  </p>
                  <details className="mt-1 text-sm text-slate-700">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-brand">What you sent</summary>
                    <div className="mt-1 space-y-3 rounded-lg bg-surface-muted p-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">Cover letter</p>
                        <p className="mt-0.5 whitespace-pre-line break-words leading-6 text-slate-800">{application.coverLetter ?? "None"}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-500">Files shared</p>
                        <p className="mt-0.5 leading-6 text-slate-800">
                          {[...(application.cvShared ? ["Your CV"] : []), ...application.documents.map(({ document }) => document.label)].join(", ") || "None"}
                        </p>
                      </div>
                      {application.answers.length ? <AnswerList answers={application.answers} /> : null}
                    </div>
                  </details>
                </div>
                <div className="flex flex-col items-end gap-3">
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                  {OPEN_APPLICATION_STATUSES.includes(application.status) ? (
                    <ActionForm action={withdrawMyApplication}>
                      <input type="hidden" name="applicationId" value={application.id} />
                      <ConfirmSubmitButton
                        title="Withdraw this application?"
                        message="The employer is told you withdrew and can no longer download your CV or documents. This cannot be undone: you cannot apply to this job again, and the application still counts toward your monthly limit."
                        confirmLabel="Withdraw application"
                      >
                        Withdraw
                      </ConfirmSubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title={status ? "No applications with this status" : "You haven't applied yet"}
          description={status ? "Try another filter." : "Search open roles and apply when you find a good fit."}
          href="/jobs"
          cta="Explore jobs"
        />
      )}
      <Pagination basePath="/applications" page={page} pageCount={pageCount} params={{ status }} />
    </main>
  );
}
