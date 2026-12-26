import type { Metadata } from "next";
import Link from "next/link";
import { deleteSavedSearchAction, updateSavedSearchAction } from "@/app/actions/saved";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Badge, Card, EmptyState, Notice, PageHeader, buttonClass, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { formatDate } from "@/lib/format";
import { MAX_SAVED_SEARCHES, NOTIFY_FREQUENCIES, SEARCH_NAME_MAX, frequencyLabels, listSavedSearches } from "@/lib/services/saved-searches";

export const metadata: Metadata = { title: "Saved searches" };

export default async function SavedSearchesPage() {
  const user = await requireUser(["EMPLOYER"]);
  const [searches, access] = await Promise.all([listSavedSearches(user), getEmployerAccess(prisma, user.id)]);
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader
        eyebrow="Saved searches"
        title="Be told when the right worker appears"
        description={`Save a search on the Find workers page and we tell you when a new worker matches it, or when a matching worker becomes available or updates their skills. Up to ${MAX_SAVED_SEARCHES} searches.`}
        action={<Link href="/candidates" className={buttonClass.primary}>New search</Link>}
      />
      {!access ? <Notice tone="warning" className="mb-6">Your plan is not active, so saved searches are paused. <Link href="/pricing" className="font-semibold underline">Choose a plan</Link> to receive matches again.</Notice> : null}
      {!user.emailVerifiedAt ? <Notice tone="warning" className="mb-6">Confirm your email address to receive matches.</Notice> : null}
      {searches.length ? (
        <ul className="space-y-4">
          {searches.map((search) => (
            <li key={search.id}>
              <Card className="sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2.5 text-[17px] font-semibold text-slate-950">{search.name}<Badge tone={search.frequency === "OFF" ? "slate" : "blue"}>{frequencyLabels[search.frequency]}</Badge></h2>
                    <ul className="mt-2 flex flex-wrap gap-1.5">{search.filters.map((filter) => <li key={filter} className="rounded-md bg-surface-sunken px-2.5 py-1 text-xs font-medium text-slate-700">{filter}</li>)}</ul>
                    <p className="mt-2 text-[13px] text-slate-500">Saved {formatDate(search.createdAt)}{search.lastNotifiedAt ? ` · last checked ${formatDate(search.lastNotifiedAt, true)}` : ""}</p>
                  </div>
                  <Link href={`/candidates?${search.query}`} className={`${buttonClass.secondary} min-h-10 px-4`}>Run search</Link>
                </div>
                <ActionForm action={updateSavedSearchAction} className="mt-5 border-t border-line pt-5">
                  <input type="hidden" name="searchId" value={search.id} />
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                    <label className="block"><span className={labelClass}>Name</span><input name="name" required minLength={2} maxLength={SEARCH_NAME_MAX} defaultValue={search.name} className={inputClass} /></label>
                    <label className="block">
                      <span className={labelClass}>Tell me</span>
                      <select name="frequency" defaultValue={search.frequency} className={inputClass}>{NOTIFY_FREQUENCIES.map((item) => <option key={item} value={item}>{frequencyLabels[item]}</option>)}</select>
                    </label>
                    <SubmitButton variant="secondary" className="min-h-11 px-4">Save</SubmitButton>
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="emailEnabled" defaultChecked={search.emailEnabled} className="h-4 w-4 accent-brand" />Also email me. Matches always appear in your notifications here.</label>
                </ActionForm>
                <ActionForm action={deleteSavedSearchAction} className="mt-3">
                  <input type="hidden" name="searchId" value={search.id} />
                  <ConfirmSubmitButton title={`Delete “${search.name}”?`} message="You will stop being told about workers matching this search." confirmLabel="Delete">Delete</ConfirmSubmitButton>
                </ActionForm>
              </Card>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No saved searches yet" description="Search for workers, then choose “Save this search” above the results." href="/candidates" cta="Find workers" />}
    </main>
  );
}
