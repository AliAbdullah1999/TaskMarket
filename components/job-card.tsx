import Link from "next/link";
import { CompanyMark, Icon } from "@/components/ui";
import { employmentLabels, formatPostedAgo, formatSalary, workplaceLabels } from "@/lib/format";

type JobCardData = {
  id: string;
  title: string;
  category: string;
  city: string;
  employmentType: string;
  workplaceType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  createdAt: Date;
  employer: {
    fullName: string;
    employerProfile: { companyName: string } | null;
  };
  _count?: { applications: number };
};

/** Wraps job rows in one bordered list with dividers. */
export function JobList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white shadow-card">{children}</ul>;
}

/** One job as a row of a JobList. The whole row is a link to the listing. */
export function JobCard({ job }: { job: JobCardData }) {
  const salary = formatSalary(job.salaryMin, job.salaryMax);
  const company = job.employer.employerProfile?.companyName ?? job.employer.fullName;

  return (
    <li className="relative flex gap-4 p-4 hover:bg-surface-muted sm:p-5">
      <CompanyMark name={company} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-base font-semibold tracking-tight text-slate-950">
            <Link href={`/jobs/${job.id}`} className="after:absolute after:inset-0 hover:text-brand">
              {job.title}
            </Link>
          </h3>
          <span className="text-xs text-slate-500">{formatPostedAgo(job.createdAt)}</span>
        </div>
        <p className="mt-0.5 text-sm text-slate-700">{company}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />{job.city === "Remote" && job.workplaceType === "REMOTE" ? "Remote" : `${job.city} · ${workplaceLabels[job.workplaceType] ?? job.workplaceType}`}</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="h-4 w-4 text-slate-400" />{employmentLabels[job.employmentType] ?? job.employmentType}</span>
          {salary ? <span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Icon name="wallet" className="h-4 w-4 text-slate-400" />{salary}</span> : null}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded-md bg-surface-sunken px-2 py-0.5 font-medium text-slate-600">{job.category}</span>
          {job._count ? <span>{job._count.applications} {job._count.applications === 1 ? "applicant" : "applicants"}</span> : null}
        </div>
      </div>
    </li>
  );
}
