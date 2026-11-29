import type { Metadata } from "next";
import Link from "next/link";
import { JobCard } from "@/components/job-card";
import { Pagination, pageParam, paginate } from "@/components/pagination";
import { createAlert } from "@/app/actions/alerts";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { EmptyState, PageHeader, inputClass } from "@/components/ui";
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
        eyebrow="Opportunities"
        title="Find your next role"
        description={`${total.toLocaleString()} ${filtered ? "matching" : "open"} ${total === 1 ? "job" : "jobs"} across Pakistan.`}
      />
      <form role="search" className="mb-8 grid gap-3 rounded-[24px] border border-[#e7eae5] bg-white p-4 shadow-[0_8px_28px_rgba(23,35,31,0.045)] sm:p-5 md:grid-cols-[2fr_1fr_1fr_auto]">
        <input name="q" defaultValue={q} maxLength={100} placeholder="Job title, skill, or company" className={inputClass} aria-label="Search jobs" />
        <select name="category" defaultValue={category} className={inputClass} aria-label="Job category">
          <option value="">All categories</option>
          {JOB_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select name="city" defaultValue={city} className={inputClass} aria-label="Location">
          <option value="">All locations</option>
          {CITIES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <div className="flex items-center gap-3">
          {filtered ? <Link href="/jobs" className="text-sm font-semibold text-slate-500 hover:text-slate-900">Clear</Link> : null}
          <button type="submit" className="min-h-11 flex-1 rounded-xl bg-[#176b52] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#10543f]">Search jobs</button>
        </div>
      </form>
      {filtered && user?.userType === "CANDIDATE" ? (
        <ActionForm action={createAlert} className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#e2e7e0] bg-[#f8faf7] px-4 py-3 [&>p]:mt-0">
          <input type="hidden" name="keyword" value={q} />
          <input type="hidden" name="category" value={category} />
          <input type="hidden" name="city" value={city} />
          <p className="min-w-0 flex-1 text-sm leading-6 text-slate-700">Get an email when new jobs match this search. <Link href="/alerts" className="font-semibold text-emerald-800 hover:underline">Manage alerts</Link></p>
          <SubmitButton variant="secondary" className="px-4 py-2" pendingLabel="Saving…">Email me new jobs like these</SubmitButton>
        </ActionForm>
      ) : null}
      {jobs.length ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {jobs.map((job) => <JobCard key={job.id} job={job} />)}
        </div>
      ) : filtered ? (
        <EmptyState title="No matching jobs" description="Try another keyword or location, or clear the filters." href="/jobs" cta="Clear filters" />
      ) : (
        <EmptyState title="No open jobs right now" description="New roles are posted regularly. Check back soon." />
      )}
      <Pagination basePath="/jobs" page={page} pageCount={pageCount} params={{ q, category, city }} />
    </main>
  );
}
