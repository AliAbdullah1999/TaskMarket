import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SaveWorkerButton } from "@/components/save-worker";
import { Breadcrumb, EmptyState, Icon, Notice, PageHeader, buttonClass, workspaceMain } from "@/components/ui";
import { workerFacts } from "@/components/worker-facts";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { getSearchableCandidates, getWorkerSignals, workerRef } from "@/lib/services/candidates";
import { savedProfileIds } from "@/lib/services/saved-workers";
import { hireTypeLabels } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Compare workers" };

const MAX_COMPARE = 5;

export default async function CompareWorkersPage(props: PageProps<"/candidates/compare">) {
  const user = await requireUser(["EMPLOYER"]);
  const access = await getEmployerAccess(prisma, user.id);
  if (!access) redirect("/candidates");
  const raw = (await props.searchParams).ids;
  const asked = [...new Set((Array.isArray(raw) ? raw : (raw ?? "").split(",")).map((id) => id.trim()).filter(Boolean))];
  const ids = asked.slice(0, MAX_COMPARE);
  const now = new Date();
  // The same rules as the search: only visible workers in the categories of this employer's plan.
  const workers = await getSearchableCandidates(ids, access.workTypes);
  const shown = workers.map((worker) => worker.id);
  const [signals, saved] = await Promise.all([getWorkerSignals(shown, now), savedProfileIds(user, shown)]);
  const columns = workers.map((worker) => ({ worker, facts: workerFacts(worker, signals.get(worker.id), now) }));
  const hrefWithout = (id: string) => {
    const rest = shown.filter((item) => item !== id);
    return rest.length ? `/candidates/compare?ids=${rest.join(",")}` : "/candidates";
  };
  const rows: { label: string; value: (column: (typeof columns)[number]) => string }[] = [
    { label: "Trade", value: ({ facts }) => facts.trade },
    { label: "Kind of worker", value: ({ worker }) => hireTypeLabels[worker.workType].worker },
    { label: "Experience", value: ({ facts }) => facts.experience },
    { label: "Checked by our team", value: ({ facts }) => facts.verification },
    { label: "Skills", value: ({ facts }) => facts.skills },
    { label: "Availability", value: ({ facts }) => facts.availability },
    { label: "Expected pay", value: ({ facts }) => facts.pay },
    { label: "Works in", value: ({ facts }) => facts.locations },
    { label: "Travel", value: ({ facts }) => facts.travel },
    { label: "Preferred hours", value: ({ facts }) => facts.hours },
    { label: "Education", value: ({ facts }) => facts.education },
    { label: "Languages", value: ({ facts }) => facts.languages },
    { label: "Certificates listed", value: ({ facts }) => facts.certifications },
    { label: "Last active", value: ({ facts }) => facts.activity },
    { label: "Profile", value: ({ facts }) => `${facts.completeness} complete · ${facts.freshness}` },
  ];

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <Breadcrumb items={[{ label: "Find workers", href: "/candidates" }, { label: "Compare" }]} />
      <PageHeader eyebrow="Compare workers" title="Side by side" description="Up to five workers at once. Names and contact details stay hidden until you unlock the worker you choose." action={<Link href="/candidates" className={buttonClass.secondary}><Icon name="arrow-left" />Back to search</Link>} />
      {asked.length > MAX_COMPARE ? <Notice tone="warning" className="mb-4">You chose {asked.length} workers. The first {MAX_COMPARE} are shown.</Notice> : null}
      {ids.length > workers.length ? <Notice tone="info" className="mb-4">{ids.length - workers.length === 1 ? "One worker you chose is" : `${ids.length - workers.length} workers you chose are`} no longer available or not covered by your plan.</Notice> : null}
      {columns.length ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-36 border-b border-line bg-brand-subtle p-4 align-bottom text-[13px] font-semibold text-slate-600 sm:w-44">Worker</th>
                {columns.map(({ worker, facts }) => (
                  <th key={worker.id} scope="col" className="min-w-56 border-b border-l border-line bg-brand-subtle p-4 align-top font-normal">
                    <div className="flex items-start gap-3">
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-brand shadow-card"><Icon name="user" className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <Link href={`/candidates/${worker.id}`} className="font-mono text-xs font-semibold text-brand hover:underline">Worker {workerRef(worker.id)}</Link>
                        <p className="mt-0.5 text-[15px] font-semibold leading-snug text-slate-950">{facts.trade}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <SaveWorkerButton profileId={worker.id} saved={saved.has(worker.id)} />
                      <Link href={hrefWithout(worker.id)} className="text-[13px] font-semibold text-slate-500 hover:text-rose-700 hover:underline">Remove</Link>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.label} className={index % 2 ? "bg-surface-muted/60" : ""}>
                  <th scope="row" className={`sticky left-0 z-10 border-b border-line p-4 align-top text-[13px] font-semibold text-slate-600 ${index % 2 ? "bg-surface-muted" : "bg-surface"}`}>{row.label}</th>
                  {columns.map((column) => <td key={column.worker.id} className="border-b border-l border-line p-4 align-top leading-6 text-slate-800">{row.value(column)}</td>)}
                </tr>
              ))}
              <tr>
                <th scope="row" className="sticky left-0 z-10 bg-surface p-4 text-[13px] font-semibold text-slate-600">Next step</th>
                {columns.map(({ worker }) => <td key={worker.id} className="border-l border-line p-4"><Link href={`/candidates/${worker.id}`} className={`${buttonClass.primary} !min-h-10 !px-4`}>View full profile<Icon name="arrow-right" /></Link></td>)}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No workers to compare" description="Tick “Compare” on up to five workers in the search results, then choose “Compare selected”." href="/candidates" cta="Go to search" />
      )}
    </main>
  );
}
