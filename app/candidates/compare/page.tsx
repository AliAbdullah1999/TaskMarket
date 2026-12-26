import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SaveWorkerButton } from "@/components/save-worker";
import { EmptyState, PageHeader } from "@/components/ui";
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
    <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <Link href="/candidates" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">← Back to search</Link>
      <PageHeader eyebrow="Compare workers" title="Side by side" description="Up to five workers at once. Names and contact details stay hidden until you unlock the worker you choose." />
      {asked.length > MAX_COMPARE ? <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">You chose {asked.length} workers. The first {MAX_COMPARE} are shown.</p> : null}
      {ids.length > workers.length ? <p className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-slate-700">{ids.length - workers.length === 1 ? "One worker you chose is" : `${ids.length - workers.length} workers you chose are`} no longer available or not covered by your plan.</p> : null}
      {columns.length ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="w-40 border-b border-line bg-surface-muted p-4 align-bottom text-xs font-semibold uppercase tracking-wider text-slate-500">Worker</th>
                {columns.map(({ worker }) => (
                  <th key={worker.id} scope="col" className="min-w-52 border-b border-l border-line p-4 align-top font-normal">
                    <Link href={`/candidates/${worker.id}`} className="font-mono text-xs font-semibold uppercase tracking-wider text-brand hover:underline">Worker {workerRef(worker.id)}</Link>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <SaveWorkerButton profileId={worker.id} saved={saved.has(worker.id)} />
                      <Link href={hrefWithout(worker.id)} className="text-xs font-semibold text-slate-500 hover:text-rose-700 hover:underline">Remove</Link>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="border-b border-line bg-surface-muted p-4 align-top text-xs font-semibold uppercase tracking-wider text-slate-500">{row.label}</th>
                  {columns.map((column) => <td key={column.worker.id} className="border-b border-l border-line p-4 align-top leading-6 text-slate-800">{row.value(column)}</td>)}
                </tr>
              ))}
              <tr>
                <th scope="row" className="bg-surface-muted p-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Next step</th>
                {columns.map(({ worker }) => <td key={worker.id} className="border-l border-line p-4"><Link href={`/candidates/${worker.id}`} className="text-sm font-semibold text-brand hover:underline">View full profile →</Link></td>)}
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
