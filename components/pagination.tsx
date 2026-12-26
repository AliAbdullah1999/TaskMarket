import Link from "next/link";
import { Icon } from "@/components/ui";

/** Page links that preserve the current filters. Renders nothing for a single page. */
export function Pagination({
  basePath,
  page,
  pageCount,
  params,
}: {
  basePath: string;
  page: number;
  pageCount: number;
  params: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) return null;
  const href = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    if (target > 1) query.set("page", String(target));
    const qs = query.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const linkClass = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-soft-strong bg-surface px-4 text-sm font-semibold text-brand-deep hover:border-brand hover:bg-brand-soft";
  const offClass = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface-muted px-4 text-sm font-semibold text-slate-400";
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      {page > 1 ? <Link href={href(page - 1)} rel="prev" className={linkClass}><Icon name="arrow-left" />Previous</Link> : <span aria-hidden="true" className={offClass}><Icon name="arrow-left" />Previous</span>}
      <span className="text-sm text-slate-600" aria-current="page">
        Page <span className="font-semibold text-slate-900 tabular-nums">{page}</span> of <span className="tabular-nums">{pageCount}</span>
      </span>
      {page < pageCount ? <Link href={href(page + 1)} rel="next" className={linkClass}>Next<Icon name="arrow-right" /></Link> : <span aria-hidden="true" className={offClass}>Next<Icon name="arrow-right" /></span>}
    </nav>
  );
}

export function pageParam(value: string | string[] | undefined) {
  const page = Number(typeof value === "string" ? value : "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function paginate(total: number, requested: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requested, pageCount);
  return { page, pageCount, skip: (page - 1) * pageSize, take: pageSize };
}
