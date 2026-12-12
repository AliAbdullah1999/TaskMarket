import type { Metadata } from "next";
import Link from "next/link";
import { Pagination, pageParam } from "@/components/pagination";
import { Badge, Card, EmptyState, Icon, PageHeader, WithIcon, buttonClass, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES, EMPLOYER_PLAN_ORDER, MEMBERSHIP_PERIOD, PLANS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { searchCandidates, workerRef } from "@/lib/services/candidates";
import { hireTypeLabels } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Find workers" };

function one(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

const sortLabels: Record<string, string> = { recent: "Recently updated", match: "Most matching skills", experience: "Most experience" };

export default async function FindWorkersPage(props: PageProps<"/candidates">) {
  const user = await requireUser(["EMPLOYER"]);
  const access = await getEmployerAccess(prisma, user.id);
  if (!access) {
    return (
      <main className="mx-auto max-w-4xl px-5 py-8 sm:px-6 sm:py-10">
        <PageHeader eyebrow="Find workers" title="Find the right person for the job" description="Search skilled workers by what they can do, where they are and how much experience they have." />
        <Card className="border-emerald-100 bg-brand-soft">
          <h2 className="text-xl font-bold text-brand-ink">Choose a plan to start searching</h2>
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

  const params = await props.searchParams;
  const q = one(params.q).trim().slice(0, 100);
  const city = (CITIES as readonly string[]).includes(one(params.city)) ? one(params.city) : "";
  const minExperienceRaw = Number(one(params.experience));
  const minExperience = Number.isInteger(minExperienceRaw) && minExperienceRaw > 0 ? minExperienceRaw : null;
  const skill = one(params.skill).trim().slice(0, 200);
  const bothTypes = access.workTypes.length > 1;
  const type = bothTypes && (one(params.type) === "DAILY_WAGE" || one(params.type) === "SALARIED") ? one(params.type) : "";
  const result = await searchCandidates({ q, skill, city, minExperience, sort: one(params.sort), page: pageParam(params.page), allowedWorkTypes: access.workTypes, workType: type });
  const wanted = new Set(result.skills);
  const unlockedRows = await prisma.contactUnlock.findMany({
    where: { employerId: user.id, status: "UNLOCKED", candidate: { candidateProfile: { id: { in: result.items.map((item) => item.id) } } } },
    select: { candidate: { select: { candidateProfile: { select: { id: true } } } } },
  });
  const unlocked = new Set(unlockedRows.map((row) => row.candidate.candidateProfile?.id));

  // Everything the search is narrowed by, so each can be shown as a chip and removed on its own.
  const current: Record<string, string> = { q, skill, type, city, experience: minExperience ? String(minExperience) : "", sort: result.sort === "recent" ? "" : result.sort };
  const hrefWithout = (key: string) => {
    const query = new URLSearchParams(Object.entries(current).filter(([name, value]) => value && name !== key));
    return query.size ? `/candidates?${query}` : "/candidates";
  };
  const chips = [
    q ? { key: "q", label: `“${q}”` } : null,
    skill ? { key: "skill", label: `Skills: ${skill}` } : null,
    type ? { key: "type", label: hireTypeLabels[type as "DAILY_WAGE" | "SALARIED"].worker } : null,
    city ? { key: "city", label: city } : null,
    minExperience ? { key: "experience", label: `${minExperience}+ years` } : null,
  ].filter((chip): chip is { key: string; label: string } => chip !== null);
  const narrowing = [type, city, minExperience].filter(Boolean).length;

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Find workers"
        title="Search worker profiles"
        description="Search by trade, skill, city and experience. You read each profile in full first; the name and contact details open when you unlock the worker you choose."
      />
      {!bothTypes ? <p className="mb-5 rounded-xl border border-line bg-white px-4 py-3 text-sm text-slate-700">Your {PLANS[access.plan].name} plan shows daily-wage and task workers. <Link href="/pricing" className="font-semibold text-brand hover:underline">Move to Pro or Business</Link> to also find salaried workers.</p> : null}

      <form role="search" className="mb-6 rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-end">
          <label className="block">
            <span className={labelClass}>Trade or keyword</span>
            <WithIcon icon="search"><input name="q" defaultValue={q} maxLength={100} placeholder="e.g. electrician, driver, accountant" className={`${inputClass} pl-11`} /></WithIcon>
          </label>
          <label className="block">
            <span className={labelClass}>Skills</span>
            <input name="skill" defaultValue={skill} maxLength={200} placeholder="e.g. welding, wiring" className={inputClass} aria-describedby="skill-hint" />
            <span id="skill-hint" className="sr-only">Separate several skills with commas</span>
          </label>
          <div className="hidden md:block"><button type="submit" className={buttonClass.primary}><Icon name="search" />Search</button></div>
        </div>

        {/* On phones the narrowing filters open from a labelled button; from md up they are always shown. Works without scripts. */}
        <input type="checkbox" id="more-filters" className="peer sr-only" defaultChecked={narrowing > 0 || result.sort !== "recent"} />
        <label htmlFor="more-filters" className="mt-3 flex min-h-11 cursor-pointer items-center justify-between rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 peer-focus-visible:ring-4 peer-focus-visible:ring-brand/15 md:hidden">
          <span>Filters{narrowing ? ` (${narrowing} applied)` : ""}</span>
          <Icon name="chevron-down" className="h-4 w-4 text-slate-500" />
        </label>
        <div className={`mt-3 hidden gap-3 peer-checked:grid md:grid ${bothTypes ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
          {bothTypes ? (
            <label className="block">
              <span className={labelClass}>Kind of worker</span>
              <select name="type" defaultValue={type} className={inputClass}>
                <option value="">Daily-wage and salaried</option>
                <option value="DAILY_WAGE">Daily-wage workers</option>
                <option value="SALARIED">Salaried workers</option>
              </select>
            </label>
          ) : null}
          <label className="block">
            <span className={labelClass}>City</span>
            <select name="city" defaultValue={city} className={inputClass}>
              <option value="">All cities</option>
              {CITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Experience</span>
            <select name="experience" defaultValue={minExperience ? String(minExperience) : ""} className={inputClass}>
              <option value="">Any experience</option>
              {[1, 2, 3, 5, 8, 10].map((years) => <option key={years} value={years}>{years}+ years</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Sort by</span>
            <select name="sort" defaultValue={result.sort} className={inputClass}>
              {Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 md:hidden"><button type="submit" className={`${buttonClass.primary} w-full`}><Icon name="search" />Search</button></div>
      </form>

      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="text-sm text-slate-600" aria-live="polite">
          <strong className="text-base font-semibold text-slate-950 tabular-nums">{result.total.toLocaleString()}</strong> {result.total === 1 ? "worker" : "workers"}{chips.length ? " match your search" : ` on your ${PLANS[access.plan].name} plan`}
        </p>
        {chips.length ? (
          <ul aria-label="Applied filters" className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <li key={chip.key}>
                <Link href={hrefWithout(chip.key)} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-slate-300 bg-white py-1 pl-3 pr-2 text-xs font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50">
                  <span className="max-w-48 truncate">{chip.label}</span>
                  <span aria-hidden="true" className="text-base leading-none text-slate-400">×</span>
                  <span className="sr-only">Remove this filter</span>
                </Link>
              </li>
            ))}
            <li><Link href="/candidates" className="px-1 text-xs font-semibold text-brand hover:underline">Clear all</Link></li>
          </ul>
        ) : null}
        <p className="ml-auto text-xs text-slate-500">
          Unlock fee: {formatPKR(access.fees.DAILY_WAGE)} daily-wage{bothTypes ? ` · ${formatPKR(access.fees.SALARIED)} salaried` : ""}
        </p>
      </div>

      {result.items.length ? (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {result.items.map((candidate) => {
            const isUnlocked = unlocked.has(candidate.id);
            return (
              <li key={candidate.id} className="flex">
                <Card className="flex w-full flex-col transition hover:border-slate-300 hover:shadow-md">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">Worker {workerRef(candidate.id)}</p>
                  <h2 className="mt-1 text-lg font-bold leading-snug text-slate-900">
                    <Link href={`/candidates/${candidate.id}`} className="hover:text-brand">{redactContact(candidate.headline) ?? "Worker profile"}</Link>
                  </h2>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                    <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />{candidate.user.city ?? "Location not set"}</span>
                    {candidate.experienceYears !== null ? <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="h-4 w-4 text-slate-400" />{candidate.experienceYears} {candidate.experienceYears === 1 ? "year" : "years"}</span> : null}
                  </p>
                  {candidate.skills.length ? (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {[...candidate.skills].sort((a, b) => Number(wanted.has(b.toLowerCase())) - Number(wanted.has(a.toLowerCase()))).slice(0, 6).map((item) => (
                        <span key={item} className={`rounded-full px-2.5 py-1 text-xs font-medium ${wanted.has(item.toLowerCase()) ? "bg-brand-soft-strong text-brand-ink" : "bg-surface-sunken text-slate-600"}`}>{redactContact(item)}</span>
                      ))}
                      {candidate.skills.length > 6 ? <span className="px-1 py-1 text-xs font-medium text-slate-500">+{candidate.skills.length - 6} more</span> : null}
                    </div>
                  ) : null}
                  {candidate.summary ? <p className="mt-3.5 line-clamp-2 whitespace-pre-line text-sm leading-6 text-slate-600">{redactContact(candidate.summary)}</p> : null}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-5">
                    {isUnlocked ? (
                      <Badge tone="green">Unlocked</Badge>
                    ) : (
                      <p className="text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{hireTypeLabels[candidate.workType].worker}</span> · <span className="tabular-nums">{formatPKR(access.fees[candidate.workType])}</span> to unlock
                      </p>
                    )}
                    <Link href={`/candidates/${candidate.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">{isUnlocked ? "View contact" : "View profile"}<Icon name="arrow-right" /></Link>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No workers match this search" description="Try a broader keyword, fewer skills or another city. Removing one filter at a time shows which one is narrowing the results." href={chips.length ? "/candidates" : undefined} cta={chips.length ? "Clear all filters" : undefined} />
      )}
      <Pagination basePath="/candidates" page={result.page} pageCount={result.pageCount} params={{ q, skill, type, city, experience: minExperience ? String(minExperience) : "", sort: result.sort === "recent" ? "" : result.sort }} />
    </main>
  );
}
