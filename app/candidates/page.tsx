import type { Metadata } from "next";
import Link from "next/link";
import { Pagination, pageParam } from "@/components/pagination";
import { Card, EmptyState, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES, PLANS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { canSearchCandidates } from "@/lib/entitlements";
import { searchCandidates } from "@/lib/services/candidates";
import { getRecommendedCandidates } from "@/lib/services/matching";

export const metadata: Metadata = { title: "Search candidates" };

function one(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function CandidatesPage(props: PageProps<"/candidates">) {
  const user = await requireUser(["EMPLOYER"]);
  if (!(await canSearchCandidates(prisma, user.id))) {
    return (
      <main className="mx-auto max-w-4xl px-5 py-8 sm:px-6 sm:py-10">
        <PageHeader eyebrow="Talent search" title="Find your next great hire" description="Search profiles that candidates have chosen to share with employers." />
        <Card className="border-emerald-100 bg-emerald-50">
          <h2 className="text-xl font-bold text-brand-strong">Included with {PLANS.EMPLOYER_GROWTH.name}</h2>
          <ul className="mt-3 space-y-1 text-sm leading-6 text-brand-strong">
            {PLANS.EMPLOYER_GROWTH.benefits.map((benefit) => <li key={benefit}>✓ {benefit}</li>)}
          </ul>
          <Link href="/pricing" className={`${buttonClass.primary} mt-5`}>View Employer Growth</Link>
        </Card>
      </main>
    );
  }

  const params = await props.searchParams;
  const q = one(params.q).trim().slice(0, 100);
  const city = (CITIES as readonly string[]).includes(one(params.city)) ? one(params.city) : "";
  const minExperienceRaw = Number(one(params.experience));
  const minExperience = Number.isInteger(minExperienceRaw) && minExperienceRaw > 0 ? minExperienceRaw : null;
  const skill = one(params.skill).trim().slice(0, 200);
  const result = await searchCandidates({ q, skill, city, minExperience, sort: one(params.sort), page: pageParam(params.page) });
  const filtered = Boolean(q || skill || city || minExperience);
  const wanted = new Set(result.skills);

  // "Recommend for a job": the employer's own listings, and the ranked profiles for the chosen one.
  const myJobs = await prisma.job.findMany({
    where: { employerId: user.id, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, title: true },
  });
  const jobId = myJobs.some((job) => job.id === one(params.job)) ? one(params.job) : "";
  const recommended = jobId ? await getRecommendedCandidates(user, jobId) : null;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader eyebrow="Talent search" title="Candidate profiles" description={`${result.total.toLocaleString()} ${result.total === 1 ? "profile" : "profiles"}. Only candidates who opted in to employer search are shown.`} />
      {myJobs.length ? (
        <section className="mb-8 rounded-xl border border-emerald-100 bg-emerald-50 p-4 sm:p-5">
          <h2 className="text-lg font-bold text-brand-strong">Recommended for one of your jobs</h2>
          <p className="mt-1 text-sm text-brand-strong">Profiles ranked by how many of their skills appear in the listing, their headline and their city. People who already applied are left out.</p>
          <form className="mt-3 flex flex-wrap items-center gap-3">
            <select name="job" defaultValue={jobId} className={`${inputClass} w-auto min-w-0 max-w-full flex-1`} aria-label="Job to recommend candidates for">
              <option value="">Choose a job</option>
              {myJobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
            </select>
            <button type="submit" className={buttonClass.primary}>Show matches</button>
            {jobId ? <Link href="/candidates" className="text-sm font-semibold text-brand-strong hover:underline">Hide</Link> : null}
          </form>
          {recommended ? (
            recommended.items.length ? (
              <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {recommended.items.map(({ candidate, matchedSkills }) => (
                  <li key={candidate.id} className="rounded-lg border border-line bg-white p-4">
                    <Link href={`/candidates/${candidate.id}`} className="font-semibold text-slate-900 hover:text-brand">{candidate.user.fullName}</Link>
                    <p className="mt-0.5 text-sm text-slate-600">{candidate.headline ?? "Candidate"} · {candidate.user.city ?? "Location not set"}</p>
                    <p className="mt-2 text-xs leading-5 text-slate-600">
                      {matchedSkills.length ? <><span className="font-semibold text-brand-strong">Matches {matchedSkills.length} {matchedSkills.length === 1 ? "skill" : "skills"}:</span> {matchedSkills.slice(0, 6).join(", ")}</> : "Headline matches the job title"}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-brand-strong">No public profiles match “{recommended.job.title}” yet. Naming the skills you need in the listing improves matching.</p>
            )
          ) : null}
        </section>
      ) : null}
      <form role="search" className="mb-8 grid gap-3 rounded-xl border border-line bg-white shadow-card p-4 shadow-xs sm:p-5 md:grid-cols-2 xl:grid-cols-[2fr_1.5fr_1fr_1fr_1fr_auto]">
        <input name="q" defaultValue={q} maxLength={100} placeholder="Keyword, headline or name" className={inputClass} aria-label="Keyword" />
        <input name="skill" defaultValue={skill} maxLength={200} placeholder="Skills, e.g. Excel, SQL" className={inputClass} aria-label="Skills, separated by commas" />
        <select name="city" defaultValue={city} className={inputClass} aria-label="Candidate location">
          <option value="">All locations</option>
          {CITIES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select name="experience" defaultValue={minExperience ? String(minExperience) : ""} className={inputClass} aria-label="Minimum experience">
          <option value="">Any experience</option>
          {[1, 2, 3, 5, 8, 10].map((years) => <option key={years} value={years}>{years}+ years</option>)}
        </select>
        <select name="sort" defaultValue={result.sort} className={inputClass} aria-label="Sort by">
          <option value="recent">Recently updated</option>
          <option value="match">Most matching skills</option>
          <option value="experience">Most experience</option>
        </select>
        <div className="flex items-center gap-3">
          {filtered ? <Link href="/candidates" className="text-sm font-semibold text-slate-500 hover:text-slate-900">Clear</Link> : null}
          <button type="submit" className="min-h-11 flex-1 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-strong">Search</button>
        </div>
      </form>
      {result.items.length ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {result.items.map((candidate) => (
            <Card key={candidate.id} className="flex flex-col">
              <h2 className="text-lg font-bold text-slate-900">
                <Link href={`/candidates/${candidate.id}`} className="hover:text-brand">{candidate.user.fullName}</Link>
              </h2>
              <p className="mt-1 text-sm text-slate-600">{candidate.headline ?? "Candidate"} · {candidate.user.city ?? "Location not set"}</p>
              {candidate.experienceYears !== null ? <p className="mt-3 text-xs font-medium text-slate-500">{candidate.experienceYears} {candidate.experienceYears === 1 ? "year" : "years"} of experience</p> : null}
              {candidate.summary ? <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm leading-6 text-slate-700">{candidate.summary}</p> : null}
              {candidate.skills.length ? (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {[...candidate.skills].sort((a, b) => Number(wanted.has(b.toLowerCase())) - Number(wanted.has(a.toLowerCase()))).slice(0, 8).map((item) => (
                    <span key={item} className={`rounded-full px-2.5 py-1 text-xs font-medium ${wanted.has(item.toLowerCase()) ? "bg-emerald-100 text-brand-strong" : "bg-surface-sunken text-slate-600"}`}>{item}</span>
                  ))}
                </div>
              ) : null}
              <Link href={`/candidates/${candidate.id}`} className="mt-auto pt-4 text-sm font-semibold text-brand hover:underline">View profile →</Link>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState title="No public profiles found" description="Try a broader search or another location. Candidates control whether their profiles appear here." href={filtered ? "/candidates" : undefined} cta={filtered ? "Clear filters" : undefined} />
      )}
      <Pagination basePath="/candidates" page={result.page} pageCount={result.pageCount} params={{ q, skill, city, experience: minExperience ? String(minExperience) : "", sort: result.sort === "recent" ? "" : result.sort }} />
    </main>
  );
}
