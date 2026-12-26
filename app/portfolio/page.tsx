import type { Metadata } from "next";
import { movePortfolioItem, removePortfolioItem, updatePortfolioItem, uploadPortfolioItem } from "@/app/actions/portfolio";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ImageFileInput } from "@/components/image-file-input";
import { Badge, Card, EmptyState, Field, Notice, PageHeader, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatFileSize } from "@/lib/services/cv";
import {
  DOCUMENT_CATEGORIES, DOCUMENT_DESCRIPTION_MAX, DOCUMENT_LABEL_MAX, DOCUMENT_VISIBILITIES, MAX_DOCUMENTS, MAX_PHOTOS,
  canBePublic, documentCategoryLabels, documentVisibilityLabels, listCandidateDocuments,
} from "@/lib/services/documents";

export const metadata: Metadata = { title: "Portfolio" };

const visibilityTone = { PRIVATE: "slate", UNLOCKED: "blue", PUBLIC: "green" } as const;

function DetailFields({ item }: { item?: { label: string; description: string | null; category: string; trade: string | null; visibility: string } }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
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
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Portfolio" title="Show your work" description="Photographs of jobs you have done, certificates, training records and work samples. You decide, item by item, who can see each one." />
      <Notice tone="info" title="Who can see what" className="mb-6">
        <ul className="list-disc space-y-1 pl-5">
          {DOCUMENT_VISIBILITIES.map((visibility) => <li key={visibility}><strong>{documentVisibilityLabels[visibility].name}:</strong> {documentVisibilityLabels[visibility].detail}</li>)}
        </ul>
        <p className="mt-2">Never upload your CNIC here. Certificates and PDF documents cannot be shown publicly, because they usually carry your name or a number. To have your identity or a certificate checked, use the Verification page.</p>
      </Notice>
      <Card className="mb-8 sm:p-8">
        <h2 className="text-lg font-semibold text-slate-950">Add an item</h2>
        <p className="mt-1 text-sm text-slate-600">{photos} of {MAX_PHOTOS} photographs and {items.length - photos} of {MAX_DOCUMENTS} documents used. Photos (JPEG, PNG, WebP) or PDF, up to 2 MB.</p>
        <ActionForm action={uploadPortfolioItem} resetOnSuccess className="mt-5 space-y-4">
          <div><span className={labelClass}>File</span><ImageFileInput name="file" required /></div>
          <DetailFields />
          <div className="flex justify-end"><SubmitButton pendingLabel="Uploading…">Add to portfolio</SubmitButton></div>
        </ActionForm>
      </Card>
      {items.length ? (
        <ul className="space-y-5">
          {items.map((item, index) => {
            const image = item.mimeType.startsWith("image/");
            return (
              <li key={item.id}>
                <Card className="sm:p-6">
                  <div className="grid gap-5 sm:grid-cols-[180px_minmax(0,1fr)]">
                    <div>
                      {image ? (
                        <a href={`/portfolio/file/${item.id}`} target="_blank" rel="noopener noreferrer">
                          {/* Served by an authorised route with no caching, so the plain element is used on purpose. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/portfolio/file/${item.id}`} alt={item.label} loading="lazy" className="aspect-[4/3] w-full rounded-xl border border-line bg-surface-sunken object-cover" />
                        </a>
                      ) : (
                        <a href={`/portfolio/file/${item.id}`} className="flex aspect-[4/3] w-full items-center justify-center rounded-xl border border-line bg-surface-muted text-sm font-semibold text-brand hover:underline">Download PDF</a>
                      )}
                      <p className="mt-2 truncate text-xs text-slate-500">{item.fileName} · {formatFileSize(item.sizeBytes)} · {formatDate(item.createdAt)}</p>
                      <div className="mt-2 flex gap-2">
                        {(["up", "down"] as const).map((direction) => (
                          <ActionForm key={direction} action={movePortfolioItem}>
                            <input type="hidden" name="documentId" value={item.id} />
                            <input type="hidden" name="direction" value={direction} />
                            <button type="submit" disabled={direction === "up" ? index === 0 : index === items.length - 1} className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{direction === "up" ? "↑ Earlier" : "↓ Later"}</button>
                          </ActionForm>
                        ))}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <Badge tone={visibilityTone[item.visibility]}>{documentVisibilityLabels[item.visibility].name}</Badge>
                        {!canBePublic(item) ? <span className="text-xs text-slate-500">Cannot be shown on the profile</span> : null}
                      </div>
                      <ActionForm action={updatePortfolioItem} className="space-y-4">
                        <input type="hidden" name="documentId" value={item.id} />
                        <DetailFields item={item} />
                        <div className="flex justify-end"><SubmitButton variant="secondary" className="min-h-10 px-4">Save changes</SubmitButton></div>
                      </ActionForm>
                      <ActionForm action={removePortfolioItem} className="mt-3 border-t border-slate-100 pt-3">
                        <input type="hidden" name="documentId" value={item.id} />
                        <ConfirmSubmitButton title="Remove this item?" message="The file is deleted and nobody can open it any more." confirmLabel="Remove">Remove</ConfirmSubmitButton>
                      </ActionForm>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="Your portfolio is empty" description="Add a photograph of a finished job or a certificate. Employers trust profiles that show real work." />}
    </main>
  );
}
