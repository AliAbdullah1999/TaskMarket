import Link from "next/link";
import { Icon } from "@/components/ui";
import { interviewModeLabels } from "@/lib/calendar";
import { applicationStatusMeta, formatDate } from "@/lib/format";

const sectionClass = "min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card";

export function DashboardSection({ title, description, href, cta, children }: { title: string; description?: string; href?: string; cta?: string; children: React.ReactNode }) {
  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-base font-semibold text-slate-950">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] text-slate-500">{description}</p> : null}
        </div>
        {href && cta ? <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-strong hover:underline">{cta}<Icon name="arrow-right" /></Link> : null}
      </div>
      {children}
    </section>
  );
}

export type AttentionItem = { key: string; count: number; label: string; detail: string; href: string; tone?: "urgent" | "normal" };

/** What the member should deal with next. Only items with something waiting are shown. */
export function AttentionList({ items, emptyText }: { items: AttentionItem[]; emptyText: string }) {
  const waiting = items.filter((item) => item.count > 0);
  return (
    <section aria-labelledby="attention-heading" className={sectionClass}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h2 id="attention-heading" className="text-base font-semibold text-slate-950">Needs your attention</h2>
        {waiting.length ? <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">{waiting.length} {waiting.length === 1 ? "item" : "items"}</span> : null}
      </div>
      {waiting.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-5 text-sm text-slate-600 sm:px-6">
          <Icon name="check" className="h-4 w-4 text-brand" /> {emptyText}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {waiting.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-muted sm:px-6">
                <span
                  className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold tabular-nums ${item.tone === "urgent" ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200" : "bg-brand-soft text-brand-ink"}`}
                >
                  {item.count}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                  <span className="block text-[13px] text-slate-500">{item.detail}</span>
                </span>
                <Icon name="arrow-right" className="h-4 w-4 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Horizontal bars, one per application status, sharing one scale. A single hue is used
 * because the bars show how many, and the row label already says which status.
 */
export function PipelineBars({ counts, order, hrefFor, labelFor }: { counts: Record<string, number>; order: readonly string[]; hrefFor?: (status: string) => string; labelFor?: (status: string) => string }) {
  const max = Math.max(1, ...order.map((status) => counts[status] ?? 0));
  return (
    <ul className="space-y-2.5 px-5 py-5 sm:px-6">
      {order.map((status) => {
        const count = counts[status] ?? 0;
        const label = labelFor?.(status) ?? applicationStatusMeta[status]?.label ?? status;
        const row = (
          <>
            <span className="w-28 shrink-0 text-sm text-slate-700">{label}</span>
            <span className="flex h-3.5 min-w-0 flex-1 items-center" aria-hidden="true">
              {count ? <span className="h-full rounded-r-[4px] bg-brand" style={{ width: `${Math.max(1.5, (count / max) * 100)}%` }} /> : <span className="h-full w-px bg-slate-300" />}
            </span>
            <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-900">{count}</span>
          </>
        );
        return (
          <li key={status}>
            {hrefFor && count ? (
              <Link href={hrefFor(status)} title={`${label}: ${count}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1 hover:bg-surface-muted">{row}</Link>
            ) : (
              <div title={`${label}: ${count}`} className="flex items-center gap-3 py-1">{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Applications received per day. Columns share one scale; hovering a column shows its day and count. */
export function DailyColumns({ days, unit }: { days: { date: Date; count: number }[]; unit: string }) {
  const max = Math.max(1, ...days.map((day) => day.count));
  const peak = days.reduce((best, day) => (day.count > best.count ? day : best), days[0]);
  return (
    <div className="px-5 py-5 sm:px-6">
      <div className="flex h-28 items-end gap-[2px] border-b border-slate-300" role="img" aria-label={`${unit} per day over the last ${days.length} days. Highest: ${peak.count} on ${formatDate(peak.date)}.`}>
        {days.map((day) => (
          <div key={day.date.toISOString()} title={`${formatDate(day.date)}: ${day.count} ${day.count === 1 ? unit.replace(/s$/, "") : unit}`} className="group relative flex h-full flex-1 items-end justify-center">
            {day.count && day === peak ? <span className="absolute text-[11px] font-semibold tabular-nums text-slate-700" style={{ bottom: `calc(${(day.count / max) * 88}% + 2px)` }}>{day.count}</span> : null}
            <span className={`w-full max-w-6 rounded-t-[4px] ${day.count ? "bg-brand group-hover:bg-brand-strong" : "bg-transparent"}`} style={{ height: day.count ? `${Math.max(3, (day.count / max) * 88)}%` : "0" }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
        <span>{formatDate(days[0].date).replace(/ \d{4}$/, "")}</span>
        <span>{formatDate(days[days.length - 1].date).replace(/ \d{4}$/, "")}</span>
      </div>
      <details className="mt-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800">View as a table</summary>
        <table className="mt-2 w-full max-w-xs text-left">
          <thead><tr><th scope="col" className="py-1 font-semibold">Day</th><th scope="col" className="py-1 text-right font-semibold">{unit}</th></tr></thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date.toISOString()} className="border-t border-line"><td className="py-1">{formatDate(day.date)}</td><td className="py-1 text-right tabular-nums">{day.count}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

type InterviewItem = { id: string; applicationId: string; jobTitle: string; withName: string; mode: string; scheduledAt: Date | null; confirmed: boolean; needsAnswer: boolean };

export function InterviewList({ items, emptyText }: { items: InterviewItem[]; emptyText: string }) {
  if (!items.length) return <p className="px-5 py-5 text-sm text-slate-600 sm:px-6">{emptyText}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/applications/${item.applicationId}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-muted sm:px-6">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">{item.confirmed && item.scheduledAt ? formatDate(item.scheduledAt, true) : item.needsAnswer ? "Times proposed: your answer needed" : "Waiting for their answer"}</span>
              <span className="block text-[13px] text-slate-500">{item.withName} · {item.jobTitle} · {interviewModeLabels[item.mode] ?? item.mode}</span>
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${item.confirmed ? "bg-emerald-50 text-emerald-800" : item.needsAnswer ? "bg-amber-50 text-amber-800" : "bg-surface-sunken text-slate-600"}`}>
              {item.confirmed ? "Confirmed" : item.needsAnswer ? "Respond" : "Proposed"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A checklist with a progress bar: which profile parts are done and which are missing. */
export function ProgressChecklist({ steps, done }: { steps: { label: string; done: boolean }[]; done: number }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken" role="img" aria-label={`${done} of ${steps.length} steps complete`}>
          <div className="h-full rounded-full bg-brand" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <span className="text-sm font-semibold tabular-nums text-slate-900">{done}/{steps.length}</span>
      </div>
      <ul className="mt-4 space-y-2.5 text-sm">
        {steps.map((step) => (
          <li key={step.label} className={`flex items-center gap-2 ${step.done ? "text-slate-500" : "font-medium text-slate-900"}`}>
            {step.done ? <Icon name="check" className="h-4 w-4 text-brand" /> : <span aria-hidden="true" className="ml-0.5 mr-0.5 h-3 w-3 rounded-full border-2 border-slate-300" />}
            <span>{step.label}</span>
            <span className="sr-only">{step.done ? "(done)" : "(missing)"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type ActivityItem = { key: string; at: Date; icon: Parameters<typeof Icon>[0]["name"]; title: string; detail?: string; href?: string; tone?: "plain" | "good" | "waiting" | "bad" };

/** A dated list of things that really happened, newest first. Each row links to its record when it has one. */
export function ActivityFeed({ items, emptyText }: { items: ActivityItem[]; emptyText: string }) {
  if (!items.length) return <p className="px-5 py-6 text-sm leading-6 text-slate-600 sm:px-6">{emptyText}</p>;
  const tones = { plain: "bg-surface-sunken text-slate-600", good: "bg-emerald-50 text-emerald-700", waiting: "bg-amber-50 text-amber-700", bad: "bg-rose-50 text-rose-700" };
  return (
    <ol className="divide-y divide-line">
      {items.map((item) => {
        const row = (
          <>
            <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tones[item.tone ?? "plain"]}`}><Icon name={item.icon} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-900">{item.title}</span>
              {item.detail ? <span className="block truncate text-[13px] text-slate-500">{item.detail}</span> : null}
            </span>
            <time dateTime={item.at.toISOString()} className="shrink-0 text-[13px] tabular-nums text-slate-500">{formatDate(item.at)}</time>
          </>
        );
        return <li key={item.key}>{item.href ? <Link href={item.href} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted sm:px-6">{row}</Link> : <div className="flex items-center gap-3 px-5 py-3 sm:px-6">{row}</div>}</li>;
      })}
    </ol>
  );
}

/** One line of a status panel: what it is, its state as a badge, and where to change it. */
export function StatusRow({ label, children, href, action }: { label: string; children: React.ReactNode; href?: string; action?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 sm:px-6">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="flex items-center gap-3">
        {children}
        {href && action ? <Link href={href} className="text-[13px] font-semibold text-brand hover:underline">{action}</Link> : null}
      </span>
    </li>
  );
}
