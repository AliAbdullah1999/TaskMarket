import type { Metadata } from "next";
import Link from "next/link";
import { createSavedSearchAction } from "@/app/actions/saved";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Pagination, pageParam } from "@/components/pagination";
import { SaveWorkerButton } from "@/components/save-worker";
import { Badge, Card, EmptyState, Icon, PageHeader, WithIcon, buttonClass, buttonSize, inputClass, labelClass, workspaceMain } from "@/components/ui";
import { WorkerBadges, payText } from "@/components/worker-facts";
import { requireUser } from "@/lib/auth";
import { describeSearch, normalizeSearchParams, searchQueryString, toCandidateSearch } from "@/lib/candidate-search-params";
import { AVAILABILITY_OPTIONS, CITIES, EDUCATION_LEVELS, EMPLOYER_PLAN_ORDER, EMPLOYMENT_TYPES, LANGUAGES, MEMBERSHIP_PERIOD, PLANS, availabilityLabels, educationLabels } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { employmentLabels, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { getWorkerSignals, searchCandidates, workerRef } from "@/lib/services/candidates";
import { NOTIFY_FREQUENCIES, frequencyLabels } from "@/lib/services/saved-searches";
import { savedProfileIds } from "@/lib/services/saved-workers";
import { hireTypeLabels } from "@/lib/services/unlocks";
import { WORKER_VERIFICATION_KINDS, verificationKindLabels } from "@/lib/services/verification";

export const metadata: Metadata = { title: "Find workers" };

const sortLabels: Record<string, string> = {
  recent: "Recently updated",
  relevance: "Best match for my search",
  match: "Most matching skills",
  experience: "Most experience",
  availability: "Available soonest",
  fresh: "Most recently confirmed",
};

export default async function FindWorkersPage(props: PageProps<"/candidates">) {
  const user = await requireUser(["EMPLOYER"]);
  const access = await getEmployerAccess(prisma, user.id);
  if (!access) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 lg:py-10">
        <PageHeader eyebrow="Find workers" title="Find the right person for the job" description="Search skilled workers by what they can do, where they are and how much experience they have." />
        <Card className="ring-brand/20 bg-brand-soft">
          <h2 className="text-xl font-semibold text-brand-ink">Choose a plan to start searching</h2>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-brand-ink">
            {EMPLOYER_PLAN_ORDER.map((key) => (
              <li key={key} className="flex gap-2"><Icon name="check" className="mt-1 h-4 w-4 shrink-0" /><span><strong>{PLANS[key].name}</strong>, {formatPKR(PLANS[key].price)} a {MEMBERSHIP_PERIOD}: {PLANS[key].description}</span></li>
            ))}
          </ul>
          <Link href="/pricing" className={`${buttonClass.primary} mt-5`}>Compare plans</Link>
        </Card>
      </main>
    );
  }

  const raw = await props.searchParams;
  const params = normalizeSearchParams(raw);
  const bothTypes = access.workTypes.length > 1;
  // A plan that covers one category has no category filter, and salary filters belong to salaried workers.
  if (!bothTypes) Object.assign(params, { type: "", salaryMin: "", salaryMax: "", employment: "" });
  const now = new Date();
  // The categories come from the plan on the server, never from the address.
  const result = await searchCandidates({ ...toCandidateSearch(params), page: pageParam(raw.page), allowedWorkTypes: access.workTypes }, now);
  const ids = result.items.map((item) => item.id);
  const [unlockedRows, signals, saved] = await Promise.all([
    prisma.contactUnlock.findMany({
      where: { employerId: user.id, status: "UNLOCKED", candidate: { candidateProfile: { id: { in: ids } } } },
      select: { candidate: { select: { candidateProfile: { select: { id: true } } } } },
    }),
    getWorkerSignals(ids, now),
    savedProfileIds(user, ids),
  ]);
  const unlocked = new Set(unlockedRows.map((row) => row.candidate.candidateProfile?.id));
  const wanted = new Set(result.skills);
  const chips = describeSearch(params);
  const sortParam = result.sort === "recent" ? "" : result.sort;
  const current = { ...params, sort: sortParam };
  const hrefWithout = (key: (typeof chips)[number]["key"]) => {
    const query = searchQueryString(current, key);
    return query ? `/candidates?${query}` : "/candidates";
  };
  const queryString = searchQueryString(current);
  const advanced = chips.filter((chip) => !["q", "skill"].includes(chip.key)).length;
  const verifiedSet = new Set(params.verified.split(",").filter(Boolean));
  const cities = new Set(params.city.split(",").filter(Boolean));

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader
        eyebrow="Find workers"
        title="Search worker profiles"
        description="Search by trade, skill, city, availability and more. You read each profile in full first; the name and contact details open when you unlock the worker you choose."
      />
      {!bothTypes ? <p className="mb-5 flex flex-wrap items-center gap-x-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">Your {PLANS[access.plan].name} plan shows daily-wage and task workers. <Link href="/pricing" className="font-semibold text-brand hover:underline">Move to Pro or Business</Link> to also find salaried workers.</p> : null}

      <div className="grid items-start gap-5 lg:grid-cols-[288px_minmax(0,1fr)]">
      {/* The form's parts are laid out by the grid above: the search bar across the top, the filters down the left. */}
      <form role="search" className="contents">
        <div className="grid gap-3 rounded-2xl border border-brand-soft-strong bg-brand-subtle p-4 sm:p-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_200px_auto] md:items-start lg:col-span-2">
          <label className="block">
            <span className={labelClass}>Trade or keyword</span>
            <WithIcon icon="search"><input name="q" defaultValue={params.q} maxLength={100} placeholder="e.g. electrician, driver, accountant" className={`${inputClass} pl-11`} aria-describedby="q-hint" /></WithIcon>
            <span id="q-hint" className="mt-1 block text-[13px] text-slate-500">Words typed together are matched as a phrase. Separate several with commas: all of them must match.</span>
          </label>
          <label className="block">
            <span className={labelClass}>Skills</span>
            <input name="skill" defaultValue={params.skill} maxLength={200} placeholder="e.g. welding, wiring" className={inputClass} aria-describedby="skill-hint" />
            <span id="skill-hint" className="mt-1 block text-[13px] text-slate-500">Separate several skills with commas: any of them matches.</span>
          </label>
          <label className="block">
            <span className={labelClass}>Sort by</span>
            <select name="sort" defaultValue={result.sort} className={inputClass}>
              {Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className="md:pt-[27px]"><button type="submit" className={`${buttonClass.primary} w-full`}><Icon name="search" />Search</button></div>
        </div>

        {/* The narrowing filters open from a labelled control and work without scripts. */}
        <input type="checkbox" id="more-filters" className="peer sr-only" defaultChecked={advanced > 0} />
        <label htmlFor="more-filters" className="flex min-h-11 cursor-pointer items-center justify-between rounded-lg border border-slate-300 bg-surface px-4 text-sm font-semibold text-slate-800 peer-focus-visible:ring-4 peer-focus-visible:ring-brand/15 lg:hidden">
          <span>Filters{advanced ? ` (${advanced} applied)` : ""}</span>
          <Icon name="chevron-down" className="h-4 w-4 text-slate-500" />
        </label>
        <div className="hidden gap-x-3 gap-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card peer-checked:grid sm:grid-cols-2 lg:sticky lg:top-24 lg:grid lg:max-h-[calc(100vh-7.5rem)] lg:grid-cols-1 lg:overflow-y-auto">
          <p className="hidden items-center justify-between text-[15px] font-semibold text-slate-900 lg:flex">Filters{advanced ? <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">{advanced} applied</span> : null}</p>
          {bothTypes ? (
            <label className="block">
              <span className={labelClass}>Kind of worker</span>
              <select name="type" defaultValue={params.type} className={inputClass}>
                <option value="">Daily-wage and salaried</option>
                <option value="DAILY_WAGE">Daily-wage workers</option>
                <option value="SALARIED">Salaried workers</option>
              </select>
            </label>
          ) : null}
          <label className="block">
            <span className={labelClass}>Can work in</span>
            <select name="workCity" defaultValue={params.workCity} className={inputClass}>
              <option value="">Anywhere</option>
              {CITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Availability</span>
            <select name="availability" defaultValue={params.availability} className={inputClass}>
              <option value="">Any</option>
              <option value="SOON">Available within a week</option>
              {AVAILABILITY_OPTIONS.map((item) => <option key={item} value={item}>{availabilityLabels[item]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Last active</span>
            <select name="active" defaultValue={params.active} className={inputClass}>
              <option value="">Any time</option>
              <option value="7">In the last 7 days</option>
              <option value="30">In the last 30 days</option>
              <option value="90">In the last 90 days</option>
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Experience from</span>
            <select name="experience" defaultValue={params.experience} className={inputClass}>
              <option value="">Any</option>
              {[1, 2, 3, 5, 8, 10, 15].map((years) => <option key={years} value={years}>{years}+ years</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Experience up to</span>
            <select name="maxExperience" defaultValue={params.maxExperience} className={inputClass}>
              <option value="">Any</option>
              {[1, 2, 3, 5, 8, 10, 15, 20].map((years) => <option key={years} value={years}>{years} years</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Education at least</span>
            <select name="education" defaultValue={params.education} className={inputClass}>
              <option value="">Any</option>
              {EDUCATION_LEVELS.slice(1).map((item) => <option key={item} value={item}>{educationLabels[item]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Language</span>
            <select name="language" defaultValue={params.language} className={inputClass}>
              <option value="">Any</option>
              {LANGUAGES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Daily wage from (PKR)</span>
            <input name="wageMin" inputMode="numeric" defaultValue={params.wageMin} placeholder="e.g. 1500" className={inputClass} />
          </label>
          <label className="block">
            <span className={labelClass}>Daily wage up to (PKR)</span>
            <input name="wageMax" inputMode="numeric" defaultValue={params.wageMax} placeholder="e.g. 3000" className={inputClass} />
          </label>
          {bothTypes ? (
            <>
              <label className="block">
                <span className={labelClass}>Monthly salary from (PKR)</span>
                <input name="salaryMin" inputMode="numeric" defaultValue={params.salaryMin} placeholder="e.g. 40000" className={inputClass} />
              </label>
              <label className="block">
                <span className={labelClass}>Monthly salary up to (PKR)</span>
                <input name="salaryMax" inputMode="numeric" defaultValue={params.salaryMax} placeholder="e.g. 80000" className={inputClass} />
              </label>
              <label className="block">
                <span className={labelClass}>Employment type</span>
                <select name="employment" defaultValue={params.employment} className={inputClass}>
                  <option value="">Any</option>
                  {EMPLOYMENT_TYPES.map((item) => <option key={item} value={item}>{employmentLabels[item] ?? item}</option>)}
                </select>
              </label>
            </>
          ) : null}
          <label className="block">
            <span className={labelClass}>Profile completeness</span>
            <select name="completeness" defaultValue={params.completeness} className={inputClass}>
              <option value="">Any</option>
              <option value="50">50% or more</option>
              <option value="70">70% or more</option>
              <option value="90">90% or more</option>
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Leave out</span>
            <input name="exclude" defaultValue={params.exclude} maxLength={100} placeholder="e.g. helper, trainee" className={inputClass} />
          </label>
          <fieldset className="sm:col-span-2 lg:col-span-1">
            <legend className={labelClass}>Lives in (choose one or more cities)</legend>
            <div className="flex flex-wrap gap-2">
              {CITIES.map((item) => (
                <label key={item} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-2.5 text-[13px] text-slate-700 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-ink">
                  <input type="checkbox" name="city" value={item} defaultChecked={cities.has(item)} className="h-4 w-4 accent-brand" />{item}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="sm:col-span-2 lg:col-span-1">
            <legend className={labelClass}>Checked by our team</legend>
            <div className="flex flex-wrap gap-2">
              {WORKER_VERIFICATION_KINDS.map((kind) => (
                <label key={kind} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-2.5 text-[13px] text-slate-700 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-ink">
                  <input type="checkbox" name="verified" value={kind} defaultChecked={verifiedSet.has(kind)} className="h-4 w-4 accent-brand" />{verificationKindLabels[kind].badge}
                </label>
              ))}
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-2.5 text-[13px] text-slate-700 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-ink">
                <input type="checkbox" name="certified" value="1" defaultChecked={params.certified === "1"} className="h-4 w-4 accent-brand" />Lists certificates
              </label>
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-2.5 text-[13px] text-slate-700 has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-ink">
                <input type="checkbox" name="relocate" value="1" defaultChecked={params.relocate === "1"} className="h-4 w-4 accent-brand" />Willing to relocate
              </label>
            </div>
          </fieldset>
          <div className="flex gap-2 sm:col-span-2 lg:sticky lg:bottom-0 lg:col-span-1 lg:-mx-4 lg:-mb-4 lg:border-t lg:border-line lg:bg-surface lg:p-4">
            <button type="submit" className={`${buttonClass.primary} flex-1`}>Apply filters</button>
            {chips.length ? <Link href="/candidates" className={buttonClass.secondary}>Clear</Link> : null}
          </div>
        </div>
      </form>

      <div className="min-w-0 lg:col-start-2">

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="text-sm text-slate-600" aria-live="polite">
          <strong className="text-base font-semibold text-slate-950 tabular-nums">{result.total.toLocaleString()}</strong> {result.total === 1 ? "worker" : "workers"}{chips.length ? " match your search" : ` on your ${PLANS[access.plan].name} plan`}
        </p>
        {chips.length ? (
          <ul aria-label="Applied filters" className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <li key={chip.key}>
                <Link href={hrefWithout(chip.key)} className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-brand-soft-strong bg-brand-soft py-1 pl-2.5 pr-2 text-xs font-semibold text-brand-ink hover:border-brand">
                  <span className="max-w-56 truncate">{chip.label}</span>
                  <span aria-hidden="true" className="text-base leading-none text-brand">×</span>
                  <span className="sr-only">Remove this filter</span>
                </Link>
              </li>
            ))}
            <li><Link href="/candidates" className="px-1 text-xs font-semibold text-brand hover:underline">Clear all</Link></li>
          </ul>
        ) : null}
        <p className="ml-auto rounded-md bg-surface-sunken px-2.5 py-1 text-xs text-slate-600">
          Unlock fee: {formatPKR(access.fees.DAILY_WAGE)} daily-wage{bothTypes ? ` · ${formatPKR(access.fees.SALARIED)} salaried` : ""}
        </p>
      </div>

      {chips.length ? (
        <details className="mb-4 rounded-2xl border border-line bg-surface shadow-card">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-5 text-sm font-semibold text-slate-900"><Icon name="bell" className="h-4 w-4 text-brand" />Save this search and be told about new matching workers</summary>
          <ActionForm action={createSavedSearchAction} className="border-t border-line p-5">
            <input type="hidden" name="query" value={queryString} />
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
              <label className="block">
                <span className={labelClass}>Name for this search</span>
                <input name="name" required minLength={2} maxLength={60} defaultValue={chips.slice(0, 2).map((chip) => chip.label.replace(/[“”]/g, "")).join(" · ").slice(0, 60)} className={inputClass} />
              </label>
              <label className="block">
                <span className={labelClass}>Tell me</span>
                <select name="frequency" defaultValue="DAILY" className={inputClass}>
                  {NOTIFY_FREQUENCIES.map((item) => <option key={item} value={item}>{frequencyLabels[item]}</option>)}
                </select>
              </label>
              <SubmitButton>Save search</SubmitButton>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="emailEnabled" defaultChecked className="h-4 w-4 accent-brand" />Also email me. Without this, matches appear only in your notifications here.</label>
          </ActionForm>
        </details>
      ) : null}

      {result.items.length ? (
        <>
          <form id="compare-form" action="/candidates/compare" method="get" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-2.5">
            <p className="text-[13px] text-slate-600">Tick “Compare” on up to five workers to see them side by side.</p>
            <button type="submit" className={`${buttonClass.secondary} ${buttonSize.sm}`}>Compare selected</button>
          </form>
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {result.items.map((candidate) => {
              const isUnlocked = unlocked.has(candidate.id);
              const pay = payText(candidate);
              return (
                <li key={candidate.id} className="flex">
                  <Card className="flex w-full flex-col transition hover:border-brand/50">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-mono text-[13px] text-slate-500">Worker {workerRef(candidate.id)}</p>
                      <Badge tone={candidate.workType === "SALARIED" ? "blue" : "slate"}>{hireTypeLabels[candidate.workType].worker}</Badge>
                    </div>
                    <h2 className="mt-1.5 text-lg font-semibold leading-snug text-slate-950">
                      <Link href={`/candidates/${candidate.id}`} className="hover:text-brand">{redactContact(candidate.headline) ?? "Worker profile"}</Link>
                    </h2>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />{candidate.user.city ?? "Location not set"}</span>
                      {candidate.experienceYears !== null ? <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="h-4 w-4 text-slate-400" />{candidate.experienceYears} {candidate.experienceYears === 1 ? "year" : "years"}</span> : null}
                      {pay ? <span className="inline-flex items-center gap-1.5"><Icon name="wallet" className="h-4 w-4 text-slate-400" />{pay}</span> : null}
                    </p>
                    <div className="mt-3"><WorkerBadges candidate={candidate} signals={signals.get(candidate.id)} now={now} compact /></div>
                    {candidate.skills.length ? (
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {[...candidate.skills].sort((a, b) => Number(wanted.has(b.toLowerCase())) - Number(wanted.has(a.toLowerCase()))).slice(0, 6).map((item) => (
                          <span key={item} className={`rounded-md px-2 py-1 text-xs font-medium ${wanted.has(item.toLowerCase()) ? "bg-brand-soft-strong text-brand-ink" : "bg-surface-sunken text-slate-700"}`}>{redactContact(item)}</span>
                        ))}
                        {candidate.skills.length > 6 ? <span className="px-1 py-1 text-xs font-medium text-slate-500">+{candidate.skills.length - 6} more</span> : null}
                      </div>
                    ) : null}
                    {candidate.summary ? <p className="mt-3.5 line-clamp-2 whitespace-pre-line text-sm leading-6 text-slate-600">{redactContact(candidate.summary)}</p> : null}
                    <div className="mt-auto pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        {isUnlocked ? (
                          <Badge tone="green">Unlocked</Badge>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 text-[13px] text-slate-600"><Icon name="lock" className="text-slate-400" /><span className="font-semibold tabular-nums text-slate-900">{formatPKR(access.fees[candidate.workType])}</span> to unlock contact</p>
                        )}
                        <Link href={`/candidates/${candidate.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">{isUnlocked ? "View contact" : "View profile"}<Icon name="arrow-right" /></Link>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                        <SaveWorkerButton profileId={candidate.id} saved={saved.has(candidate.id)} />
                        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                          <input type="checkbox" name="ids" value={candidate.id} form="compare-form" className="h-4 w-4 accent-brand" />Compare
                        </label>
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <EmptyState title="No workers match this search" description="Try a broader keyword, fewer skills or another city. Removing one filter at a time shows which one is narrowing the results. You can also save this search to be told when a matching worker joins." href={chips.length ? "/candidates" : undefined} cta={chips.length ? "Clear all filters" : undefined} />
      )}
      <Pagination basePath="/candidates" page={result.page} pageCount={result.pageCount} params={current} />
      </div>
      </div>
    </main>
  );
}
