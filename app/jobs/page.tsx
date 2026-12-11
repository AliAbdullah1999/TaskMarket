import type { Metadata } from "next";
import Link from "next/link";
import { JobCard, JobList } from "@/components/job-card";
import { Pagination, pageParam, paginate } from "@/components/pagination";
import { createAlert } from "@/app/actions/alerts";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { EmptyState, Field, Icon, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { CITIES, JOB_CATEGORIES, PAGE_SIZE } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { jobSearchWhere } from "@/lib/services/jobs";

export const metadata: Metadata = { title: "Find jobs" };

function one(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function JobsPage(props: PageProps<"/jobs">) {
  const params = await props.searchParams;
  const q = one(params.q).trim().slice(0, 100);
  const category = (JOB_CATEGORIES as readonly string[]).includes(one(params.category)) ? one(params.category) : "";
  const city = (CITIES as readonly string[]).includes(one(params.city)) ? one(params.city) : "";

  // Every filter is ANDed so they narrow results together.
  const where = jobSearchWhere({ q, category, city }, new Date());

  const total = await prisma.job.count({ where });
  const { page, pageCount, skip, take } = paginate(total, pageParam(params.page), PAGE_SIZE);
  const jobs = await prisma.job.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    include: {
      employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } },
      _count: { select: { applications: true } },
    },
  });
  const filtered = Boolean(q || category || city);
  const user = await getCurrentUser();

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Jobs"
        title="Find your next role"
        description={`${total.toLocaleString()} ${filtered ? "matching" : "open"} ${total === 1 ? "job" : "jobs"} across Pakistan.`}
      />
      <div className="grid gap-6 lg:grid-cols-[270px_minmax(0,1fr)] lg:items-start">
        <form role="search" className="grid gap-4 rounded-xl border border-line bg-white shadow-card p-5 sm:grid-cols-3 lg:sticky lg:top-24 lg:grid-cols-1">
          <Field label="Keyword" className="sm:col-span-3 lg:col-span-1">
            <input name="q" defaultValue={q} maxLength={100} placeholder="Job title, skill or company" className={inputClass} />
          </Field>
          <Field label="Category">
            <select name="category" defaultValue={category} className={inputClass}>
              <option value="">All categories</option>
              {JOB_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Location">
            <select name="city" defaultValue={city} className={inputClass}>
              <option value="">All locations</option>
              {CITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <div className="flex items-end gap-3 lg:flex-col lg:items-stretch">
            <button type="submit" className={`${buttonClass.primary} flex-1`}><Icon name="search" />Search jobs</button>
            {filtered ? <Link href="/jobs" className="inline-flex min-h-11 items-center justify-center text-sm font-medium text-slate-600 hover:text-slate-950">Clear filters</Link> : null}
          </div>
        </form>

        <div className="min-w-0">
          {filtered && user?.userType === "CANDIDATE" ? (
            <ActionForm action={createAlert} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-white px-4 py-3 [&>p]:mt-0">
              <input type="hidden" name="keyword" value={q} />
              <input type="hidden" name="category" value={category} />
              <input type="hidden" name="city" value={city} />
              <p className="min-w-0 flex-1 text-sm leading-6 text-slate-700">Get an email when new jobs match this search. <Link href="/alerts" className="font-semibold text-brand hover:underline">Manage alerts</Link></p>
              <SubmitButton variant="secondary" className="px-4" pendingLabel="Saving…">Email me new jobs like these</SubmitButton>
            </ActionForm>
          ) : null}
          {jobs.length ? (
            <JobList>{jobs.map((job) => <JobCard key={job.id} job={job} />)}</JobList>
          ) : filtered ? (
            <EmptyState title="No matching jobs" description="Try another keyword or location, or clear the filters." href="/jobs" cta="Clear filters" />
          ) : (
            <EmptyState title="No open jobs right now" description="New roles are posted regularly. Check back soon." />
          )}
          <Pagination basePath="/jobs" page={page} pageCount={pageCount} params={{ q, category, city }} />
        </div>
      </div>
    </main>
  );
}
