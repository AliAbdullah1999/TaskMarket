import type { Metadata } from "next";
import { movePortfolioItem, removePortfolioItem, updatePortfolioItem, uploadPortfolioItem } from "@/app/actions/portfolio";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ImageFileInput } from "@/components/image-file-input";
import Link from "next/link";
import { Badge, EmptyState, Field, Icon, PageHeader, Panel, buttonClass, inputClass, labelClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatFileSize } from "@/lib/services/cv";
import {
  DOCUMENT_CATEGORIES, DOCUMENT_DESCRIPTION_MAX, DOCUMENT_LABEL_MAX, DOCUMENT_VISIBILITIES, MAX_DOCUMENTS, MAX_PHOTOS,
  canBePublic, documentCategoryLabels, documentVisibilityLabels, listCandidateDocuments,
} from "@/lib/services/documents";

export const metadata: Metadata = { title: "Portfolio" };

const visibilityTone = { PRIVATE: "slate", UNLOCKED: "blue", PUBLIC: "green" } as const;

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <p className="text-sm text-slate-600"><span className="text-lg font-semibold text-slate-950 tabular-nums">{used}</span> of {max}</p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-soft-strong" role="img" aria-label={`${used} of ${max} ${label.toLowerCase()} used`}><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.round((used / max) * 100))}%` }} /></div>
    </div>
  );
}

function DetailFields({ item, stacked = false }: { item?: { label: string; description: string | null; category: string; trade: string | null; visibility: string }; stacked?: boolean }) {
  return (
    <>
      <div className={`grid gap-4 ${stacked ? "" : "sm:grid-cols-2"}`}>
        <Field label="Title"><input name="label" required minLength={2} maxLength={DOCUMENT_LABEL_MAX} defaultValue={item?.label ?? ""} placeholder="e.g. Kitchen wiring, DHA Lahore" className={inputClass} /></Field>
        <Field label="What it is">
          <select name="category" defaultValue={item?.category ?? "WORK_PHOTO"} className={inputClass}>
            {DOCUMENT_CATEGORIES.map((category) => <option key={category} value={category}>{documentCategoryLabels[category]}</option>)}
          </select>
        </Field>
        <Field label="Trade or skill it shows" hint="Optional"><input name="trade" maxLength={60} defaultValue={item?.trade ?? ""} placeholder="e.g. Electrician" className={inputClass} /></Field>
        <Field label="Who can see it">
          <select name="visibility" defaultValue={item?.visibility ?? "PRIVATE"} className={inputClass}>
            {DOCUMENT_VISIBILITIES.map((visibility) => <option key={visibility} value={visibility}>{documentVisibilityLabels[visibility].name}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Description" hint="Optional. Do not write your phone number or address: it is hidden from employers."><textarea name="description" rows={2} maxLength={DOCUMENT_DESCRIPTION_MAX} defaultValue={item?.description ?? ""} className={inputClass} /></Field>
    </>
  );
}

export default async function PortfolioPage() {
  const user = await requireUser(["CANDIDATE"]);
  const items = await listCandidateDocuments(user.id);
  const photos = items.filter((item) => item.mimeType.startsWith("image/")).length;

  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader
        eyebrow="Portfolio"
        title="Show your work"
        description="Photographs of jobs you have done, certificates, training records and work samples. You decide, item by item, who can see each one."
        action={<Link href="/profile" className={buttonClass.secondary}>Back to my profile</Link>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Meter label="Photographs" used={photos} max={MAX_PHOTOS} />
        <Meter label="Documents" used={items.length - photos} max={MAX_DOCUMENTS} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel icon="upload" title="Add an item" description="Photos (JPEG, PNG, WebP) or PDF, up to 2 MB.">
          <ActionForm action={uploadPortfolioItem} resetOnSuccess className="space-y-4">
            <div><span className={labelClass}>File</span><ImageFileInput name="file" required /></div>
            <DetailFields />
            <div className="flex justify-end"><SubmitButton pendingLabel="Uploading…">Add to portfolio</SubmitButton></div>
          </ActionForm>
        </Panel>
        <Panel icon="eye" title="Who can see what" flush>
          <ul className="divide-y divide-line">
            {DOCUMENT_VISIBILITIES.map((visibility) => (
              <li key={visibility} className="px-5 py-3.5">
                <Badge tone={visibilityTone[visibility]}>{documentVisibilityLabels[visibility].name}</Badge>
                <p className="mt-1.5 text-[13px] leading-5 text-slate-600">{documentVisibilityLabels[visibility].detail}</p>
              </li>
            ))}
          </ul>
          <div className="flex gap-2.5 border-t border-amber-200 bg-amber-50 px-5 py-3.5">
            <Icon name="alert" className="mt-0.5 text-amber-700" />
            <p className="text-[13px] leading-5 text-amber-950">Never upload your CNIC here. Certificates and PDF documents cannot be shown publicly, because they usually carry your name or a number. To have your identity or a certificate checked, use the <Link href="/verification" className="font-semibold underline">Verification page</Link>.</p>
          </div>
        </Panel>
      </div>

      <h2 className="mb-4 mt-10 text-lg font-semibold text-slate-950">Your items <span className="font-normal text-slate-500 tabular-nums">({items.length})</span></h2>
      {items.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => {
            const image = item.mimeType.startsWith("image/");
            return (
              <li key={item.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {image ? (
                  <a href={`/portfolio/file/${item.id}`} target="_blank" rel="noopener noreferrer" className="block border-b border-line">
                    {/* Served by an authorised route with no caching, so the plain element is used on purpose. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/portfolio/file/${item.id}`} alt={item.label} loading="lazy" className="aspect-[4/3] w-full bg-surface-sunken object-cover" />
                  </a>
                ) : (
                  <a href={`/portfolio/file/${item.id}`} className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 border-b border-line bg-brand-subtle text-sm font-semibold text-brand hover:underline"><Icon name="file" className="h-8 w-8" />Download PDF</a>
                )}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={visibilityTone[item.visibility]}>{documentVisibilityLabels[item.visibility].name}</Badge>
                    <span className="text-[13px] text-slate-500">{documentCategoryLabels[item.category]}</span>
                  </div>
                  <h3 className="mt-2 break-words text-[15px] font-semibold text-slate-950">{item.label}</h3>
                  {item.trade ? <p className="mt-0.5 text-[13px] text-slate-600">{item.trade}</p> : null}
                  <p className="mt-1.5 truncate text-[13px] text-slate-500">{formatFileSize(item.sizeBytes)} · added {formatDate(item.createdAt)}</p>
                  {!canBePublic(item) ? <p className="mt-1.5 text-[13px] text-slate-500">Cannot be shown on the profile</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {(["up", "down"] as const).map((direction) => (
                      <ActionForm key={direction} action={movePortfolioItem}>
                        <input type="hidden" name="documentId" value={item.id} />
                        <input type="hidden" name="direction" value={direction} />
                        <button type="submit" disabled={direction === "up" ? index === 0 : index === items.length - 1} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-semibold text-slate-700 hover:border-brand hover:text-brand-deep disabled:opacity-40"><Icon name={direction === "up" ? "arrow-left" : "arrow-right"} className="h-3.5 w-3.5" />{direction === "up" ? "Earlier" : "Later"}</button>
                      </ActionForm>
                    ))}
                  </div>
                  <details className="group mt-4 border-t border-line pt-3">
                    <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-sm font-semibold text-brand [&::-webkit-details-marker]:hidden">Edit or remove<Icon name="chevron-down" className="transition-transform group-open:rotate-180" /></summary>
                    <ActionForm action={updatePortfolioItem} className="mt-3 space-y-4">
                      <input type="hidden" name="documentId" value={item.id} />
                      <DetailFields item={item} stacked />
                      <SubmitButton variant="secondary" className="min-h-10 w-full px-4">Save changes</SubmitButton>
                    </ActionForm>
                    <ActionForm action={removePortfolioItem} className="mt-3 border-t border-line pt-3">
                      <input type="hidden" name="documentId" value={item.id} />
                      <ConfirmSubmitButton title="Remove this item?" message="The file is deleted and nobody can open it any more." confirmLabel="Remove">Remove this item</ConfirmSubmitButton>
                    </ActionForm>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="Your portfolio is empty" description="Add a photograph of a finished job or a certificate, so employers can see the kind of work you do." />}
    </main>
  );
}
