import type { Metadata } from "next";
import Link from "next/link";
import { addNoteAction, createFolderAction, deleteFolderAction, deleteNoteAction, moveWorkerAction, renameFolderAction, unsaveWorkerAction } from "@/app/actions/saved";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { Pagination, pageParam } from "@/components/pagination";
import { Badge, Card, EmptyState, Icon, PageHeader, WithIcon, buttonClass, inputClass } from "@/components/ui";
import { WorkerBadges } from "@/components/worker-facts";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { getWorkerSignals, workerRef } from "@/lib/services/candidates";
import { FOLDER_NAME_MAX, NOTE_MAX, ensureDefaultFolders, listFolders, listSavedWorkers } from "@/lib/services/saved-workers";

export const metadata: Metadata = { title: "Saved workers" };

export default async function SavedWorkersPage(props: PageProps<"/saved">) {
  const user = await requireUser(["EMPLOYER"]);
  const params = await props.searchParams;
  const folderId = typeof params.folder === "string" ? params.folder : "";
  const q = typeof params.q === "string" ? params.q : "";
  await ensureDefaultFolders(user);
  const now = new Date();
  const [{ folders, unfiled, total }, result] = await Promise.all([listFolders(user), listSavedWorkers(user, { folderId: folderId || undefined, q, page: pageParam(params.page) }, now)]);
  const signals = await getWorkerSignals(result.items.flatMap((item) => (item.profile ? [item.profile.id] : [])), now);
  const activeFolder = folders.find((folder) => folder.id === folderId);
  const compareIds = result.items.flatMap((item) => (item.profile ? [item.profile.id] : [])).slice(0, 5);
  const folderLink = (id: string, label: string, count: number) => (
    <Link href={id ? `/saved?folder=${id}` : "/saved"} aria-current={folderId === id ? "page" : undefined} className={`flex min-h-10 items-center justify-between gap-3 rounded-lg px-3 text-sm font-medium ${folderId === id ? "bg-brand-soft text-brand-ink" : "text-slate-700 hover:bg-surface-muted"}`}>
      <span className="truncate">{label}</span><span className="text-xs tabular-nums text-slate-500">{count}</span>
    </Link>
  );

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader eyebrow="Saved workers" title="Your shortlist" description="Workers you saved, organised in your own folders, with your private notes. Only your account can see this page; workers are never told they were saved." />
      <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Card className="p-4">
            <nav aria-label="Folders" className="space-y-1">
              {folderLink("", "All saved workers", total)}
              {folders.map((folder) => <div key={folder.id}>{folderLink(folder.id, folder.name, folder.count)}</div>)}
              {unfiled ? folderLink("none", "No folder", unfiled) : null}
            </nav>
            <ActionForm action={createFolderAction} resetOnSuccess className="mt-4 border-t border-line pt-4">
              <label className="block text-xs font-semibold text-slate-700" htmlFor="new-folder">New folder</label>
              <div className="mt-1.5 flex gap-2">
                <input id="new-folder" name="name" required maxLength={FOLDER_NAME_MAX} placeholder="e.g. Site A crew" className={`${inputClass} min-w-0`} />
                <SubmitButton variant="secondary" className="min-h-10 px-3">Add</SubmitButton>
              </div>
            </ActionForm>
          </Card>
          {activeFolder ? (
            <Card className="p-4">
              <p className="text-xs font-semibold text-slate-700">This folder</p>
              <ActionForm action={renameFolderAction} className="mt-2">
                <input type="hidden" name="folderId" value={activeFolder.id} />
                <div className="flex gap-2">
                  <input name="name" required maxLength={FOLDER_NAME_MAX} defaultValue={activeFolder.name} aria-label="Folder name" className={`${inputClass} min-w-0`} />
                  <SubmitButton variant="secondary" className="min-h-10 px-3">Rename</SubmitButton>
                </div>
              </ActionForm>
              <ActionForm action={deleteFolderAction} className="mt-3">
                <input type="hidden" name="folderId" value={activeFolder.id} />
                <ConfirmSubmitButton title={`Delete “${activeFolder.name}”?`} message="The workers in it stay saved, without a folder. Your notes are kept." confirmLabel="Delete folder">Delete folder</ConfirmSubmitButton>
              </ActionForm>
            </Card>
          ) : null}
        </aside>
        <div className="min-w-0">
          <form role="search" className="mb-5 flex flex-wrap items-end gap-3">
            {folderId ? <input type="hidden" name="folder" value={folderId} /> : null}
            <label className="block min-w-0 flex-1">
              <span className="sr-only">Search saved workers</span>
              <WithIcon icon="search"><input name="q" defaultValue={result.q} maxLength={100} placeholder="Search by trade, skill or your notes" className={`${inputClass} pl-11`} /></WithIcon>
            </label>
            <button type="submit" className={buttonClass.secondary}>Search</button>
            {compareIds.length > 1 ? <Link href={`/candidates/compare?ids=${compareIds.join(",")}`} className={buttonClass.secondary}>Compare first {compareIds.length}</Link> : null}
          </form>
          {result.items.length ? (
            <ul className="space-y-4">
              {result.items.map((item) => (
                <li key={item.id}>
                  <Card className="sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        {item.profile ? (
                          <>
                            <p className={item.unlockedName ? "text-sm font-medium text-slate-600" : "font-mono text-xs text-slate-500"}>{item.unlockedName ?? `Worker ${workerRef(item.profile.id)}`}</p>
                            <h2 className="mt-1 text-[17px] font-semibold text-slate-950"><Link href={`/candidates/${item.profile.id}`} className="hover:text-brand">{redactContact(item.profile.headline) ?? "Worker profile"}</Link></h2>
                            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-slate-600">
                              <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4 text-slate-400" />{item.profile.user.city ?? "Location not set"}</span>
                              {item.profile.experienceYears !== null ? <span>{item.profile.experienceYears} {item.profile.experienceYears === 1 ? "year" : "years"}</span> : null}
                            </p>
                            <div className="mt-2.5"><WorkerBadges candidate={item.profile} signals={signals.get(item.profile.id)} now={now} compact /></div>
                          </>
                        ) : (
                          <>
                            <h2 className="text-lg font-semibold text-slate-900">Worker no longer available</h2>
                            <p className="mt-1 text-sm text-slate-600">This worker hid their profile, closed their account or is outside your current plan. Your notes are kept.</p>
                          </>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        {item.unlockedName ? <Badge tone="green">Unlocked</Badge> : null}
                        <span className="text-[13px] text-slate-500">Saved {formatDate(item.savedAt)}</span>
                      </div>
                    </div>
                    {item.profileId ? (
                      <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                        <ActionForm action={moveWorkerAction} className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="profileId" value={item.profileId} />
                          <label className="block">
                            <span className="mb-1 block text-xs font-semibold text-slate-700">Folder</span>
                            <select name="folderId" defaultValue={item.folderId ?? ""} className={`${inputClass} min-w-44 py-2`}>
                              <option value="">No folder</option>
                              {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
                            </select>
                          </label>
                          <SubmitButton variant="secondary" className="min-h-10 px-3">Move</SubmitButton>
                        </ActionForm>
                        <ActionForm action={unsaveWorkerAction} className="ml-auto">
                          <input type="hidden" name="profileId" value={item.profileId} />
                          <ConfirmSubmitButton title="Remove from saved workers?" message="The worker leaves your shortlist. Your notes are kept and show again if you save this worker later." confirmLabel="Remove">Remove</ConfirmSubmitButton>
                        </ActionForm>
                      </div>
                    ) : null}
                    {item.profileId ? (
                      <details className="mt-4 rounded-lg border border-line bg-surface-muted" open={item.notes.length > 0}>
                        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-slate-800">Private notes ({item.notes.length})</summary>
                        <div className="border-t border-line p-4">
                          {item.notes.length ? (
                            <ul className="mb-4 space-y-2.5">
                              {item.notes.map((note) => (
                                <li key={note.id} className="rounded-lg border border-line bg-surface p-3">
                                  <p className="whitespace-pre-line text-sm leading-6 text-slate-800">{note.body}</p>
                                  <div className="mt-1 flex items-center justify-between gap-3">
                                    <span className="text-[13px] text-slate-500">{formatDate(note.createdAt, true)}</span>
                                    <ActionForm action={deleteNoteAction}><input type="hidden" name="noteId" value={note.id} /><button type="submit" className="text-xs font-semibold text-rose-700 hover:underline">Delete</button></ActionForm>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          <ActionForm action={addNoteAction} resetOnSuccess>
                            <input type="hidden" name="profileId" value={item.profileId} />
                            <label className="block"><span className="sr-only">New note</span><textarea name="body" required rows={2} maxLength={NOTE_MAX} placeholder="Add a note only you can see" className={inputClass} /></label>
                            <SubmitButton variant="secondary" className="mt-2 min-h-10 px-4">Add note</SubmitButton>
                          </ActionForm>
                        </div>
                      </details>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={result.q || folderId ? "Nothing here" : "You have not saved any workers yet"} description={result.q || folderId ? "No saved worker matches. Try another folder or another word." : "Choose “Save” on a worker in the search results to build a shortlist."} href="/candidates" cta="Find workers" />
          )}
          <Pagination basePath="/saved" page={result.page} pageCount={result.pageCount} params={{ folder: folderId, q: result.q }} />
        </div>
      </div>
    </main>
  );
}
