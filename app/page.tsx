import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CategoryIcon } from "@/components/category-icon";
import { JobCard, JobList } from "@/components/job-card";
import { Icon, buttonClass, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { CITIES, JOB_CATEGORIES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { publicJobWhere } from "@/lib/entitlements";

/** Counts are shown on the home page only once they are large enough to reassure a visitor. */
const SHOW_COUNT_FROM = 25;

const candidateSteps = [
  ["Create your profile", "Add your experience, skills and CV once."],
  ["Search open roles", "Filter by title, field or city, and save a search as an email alert."],
  ["Apply and track", "Follow every application from applied to hired in one place."],
];

const employerSteps = [
  ["Set up your company", "Create an employer account and company profile."],
  ["Publish a job", "Describe the role, the requirements and the salary range."],
  ["Review applicants", "Shortlist, reject or hire, and candidates are told automatically."],
];

function Steps({ steps }: { steps: string[][] }) {
  return (
    <ol className="mt-5 space-y-4">
      {steps.map(([title, description], index) => (
        <li key={title} className="flex gap-3.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-xs font-semibold text-slate-700 tabular-nums">{index + 1}</span>
          <div>
            <p className="text-sm font-semibold text-slate-900">{title}</p>
            <p className="mt-0.5 text-sm leading-6 text-slate-600">{description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  const now = new Date();
  const [openJobs, employers, jobs] = await Promise.all([
    prisma.job.count({ where: publicJobWhere(now) }),
    prisma.user.count({ where: { userType: "EMPLOYER", status: "ACTIVE" } }),
    prisma.job.findMany({
      where: publicJobWhere(now),
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        employer: { select: { fullName: true, employerProfile: { select: { companyName: true } } } },
        _count: { select: { applications: true } },
      },
    }),
  ]);
  const facts = [
    openJobs >= SHOW_COUNT_FROM ? `${openJobs.toLocaleString()} open jobs` : null,
    employers >= SHOW_COUNT_FROM ? `${employers.toLocaleString()} employers hiring` : null,
    "Free to join",
    "Your contact details stay private",
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <main>
      <section className="border-b border-line bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-14 lg:py-20">
          <div>
            <p className="text-sm font-medium text-brand">Jobs and hiring across Pakistan</p>
            <h1 className="mt-3 max-w-xl text-4xl font-semibold leading-[1.1] tracking-tight text-slate-950 sm:text-5xl">
              Find work that moves your career forward.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Search open roles, apply with your profile and CV, and track every application. Employers publish jobs and manage applicants in one place.
            </p>

            <form action="/jobs" role="search" className="mt-8 grid max-w-xl gap-2 rounded-xl border border-line bg-surface-muted p-2 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
              <input name="q" maxLength={100} placeholder="Job title, skill or company" aria-label="Search jobs" className={inputClass} />
              <select name="city" defaultValue="" aria-label="Location" className={inputClass}>
                <option value="">All locations</option>
                {CITIES.map((city) => <option key={city}>{city}</option>)}
              </select>
              <button type="submit" className={buttonClass.primary}><Icon name="search" />Search</button>
            </form>

            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              {facts.map((fact) => (
                <li key={fact} className="inline-flex items-center gap-1.5"><Icon name="check" className="h-4 w-4 text-brand" />{fact}</li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-slate-600">
              Hiring? <Link href="/signup?role=EMPLOYER" className="font-semibold text-brand hover:underline">Post a job for free</Link>
            </p>
          </div>

          <Image
            src="/images/home-hero.jpg"
            alt="A young professional working on her laptop in a bright office"
            width={1400}
            height={788}
            priority
            sizes="(min-width: 1024px) 520px, 100vw"
            className="aspect-[4/3] w-full rounded-xl object-cover object-[35%_center]"
          />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">Latest jobs</h2>
          <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-strong">View all jobs<Icon name="arrow-right" /></Link>
        </div>
        {jobs.length ? (
          <JobList>{jobs.map((job) => <JobCard key={job.id} job={job} />)}</JobList>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h3 className="text-base font-semibold tracking-tight text-slate-950">Be among the first to post or apply</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">Create a candidate profile or join as an employer to get started.</p>
            <Link href="/signup" className={`${buttonClass.primary} mt-5`}>Create an account</Link>
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-14 sm:px-6">
        <h2 className="mb-5 text-2xl font-semibold tracking-tight text-slate-950">Browse by field</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {JOB_CATEGORIES.map((category) => (
            <Link
              key={category}
              href={`/jobs?category=${encodeURIComponent(category)}`}
              className="group flex items-center gap-3 rounded-lg border border-line bg-white px-4 py-3.5 text-sm font-medium text-slate-800 hover:border-slate-300 hover:bg-surface-muted"
            >
              <CategoryIcon category={category} className="h-5 w-5 text-slate-500 group-hover:text-brand" />
              <span className="flex-1">{category}</span>
              <Icon name="arrow-right" className="h-4 w-4 text-slate-300 group-hover:text-brand" />
            </Link>
          ))}
        </div>
      </section>

      <section className="border-t border-line bg-white">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">How it works</h2>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-line p-6 sm:p-7">
              <Image src="/images/home-candidates.jpg" alt="A candidate shaking hands with a hiring manager after an interview" width={1400} height={788} sizes="(min-width: 1024px) 560px, 100vw" className="mb-6 aspect-[16/9] w-full rounded-lg object-cover" />
              <p className="text-sm font-medium text-brand">For candidates</p>
              <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-950">Take the next step in your career</h3>
              <Steps steps={candidateSteps} />
              <Link href="/signup?role=CANDIDATE" className={`${buttonClass.primary} mt-6`}>Build your profile</Link>
            </div>
            <div className="rounded-xl border border-line p-6 sm:p-7">
              <Image src="/images/home-employers.jpg" alt="A hiring team collaborating around a table with laptops" width={1400} height={933} sizes="(min-width: 1024px) 560px, 100vw" className="mb-6 aspect-[16/9] w-full rounded-lg object-cover" />
              <p className="text-sm font-medium text-brand">For employers</p>
              <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-950">Find the people your team needs</h3>
              <Steps steps={employerSteps} />
              <Link href="/signup?role=EMPLOYER" className={`${buttonClass.dark} mt-6`}>Start hiring</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
