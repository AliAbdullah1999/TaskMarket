import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { addNoteAction, deleteNoteAction, moveWorkerAction } from "@/app/actions/saved";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SaveWorkerButton } from "@/components/save-worker";
import { UnlockPanel } from "@/components/unlock-panel";
import { Card, Icon, inputClass, labelClass } from "@/components/ui";
import { WorkerBadges, workerFacts } from "@/components/worker-facts";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { formatDate } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { PUBLIC_CANDIDATE_SELECT, getSearchableCandidate, getWorkerSignals, workerRef } from "@/lib/services/candidates";
import { documentCategoryLabels, listPortfolioForEmployer } from "@/lib/services/documents";
import { onlinePaymentEnabled } from "@/lib/services/payments";
import { NOTE_MAX, getSavedState, listFolders, listWorkerNotes } from "@/lib/services/saved-workers";
import { getUnlockForProfile, getUnlockedContact, hireTypeLabels, listReplaceableHirings } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Worker profile" };

export default async function WorkerProfilePage(props: PageProps<"/candidates/[id]">) {
  const user = await requireUser(["EMPLOYER"]);
  const { id } = await props.params;
  // A worker this employer already paid for stays reachable even if the plan lapsed or the profile was hidden since.
  const contact = await getUnlockedContact(user, id);
  const access = await getEmployerAccess(prisma, user.id);
  if (!contact && !access) redirect("/candidates");
  const candidate = contact
    ? await prisma.candidateProfile.findUnique({ where: { id }, select: PUBLIC_CANDIDATE_SELECT })
    // A worker outside the plan's categories is not shown at all.
    : await getSearchableCandidate(id, access?.workTypes);
  // Hidden profiles and inactive accounts resolve to "not found" rather than revealing that they exist.
  if (!candidate) notFound();
  const now = new Date();
  const [unlock, signals, portfolio, saved] = await Promise.all([
    getUnlockForProfile(user, id),
    getWorkerSignals([id], now),
    listPortfolioForEmployer(user, id, now),
    getSavedState(user, id),
  ]);
  const fee = access && access.workTypes.includes(candidate.workType) ? access.fees[candidate.workType] : null;
  const replaceable = !contact && fee !== null && candidate.workType === "SALARIED" ? await listReplaceableHirings(user) : [];
  // Notes can be kept about a worker the employer saved or unlocked.
  const canNote = Boolean(saved || contact);
  const [notes, folders] = await Promise.all([canNote ? listWorkerNotes(user, id) : [], saved ? listFolders(user) : null]);
  const facts = workerFacts(candidate, signals.get(id), now);
  const photos = portfolio.filter((item) => item.mimeType.startsWith("image/"));
  const files = portfolio.filter((item) => !item.mimeType.startsWith("image/"));
  const rows: [string, string | null][] = [
    ["Availability", facts.availability],
    [candidate.workType === "SALARIED" ? "Expected salary" : "Expected pay", facts.pay],
    ["Employment", facts.employment],
    ["Works in", facts.locations],
    ["Travel", facts.travel],
    ["Preferred hours", facts.hours],
    ["Education", facts.education],
    ["Languages", facts.languages],
    ["Certificates listed", facts.certifications],
    ["Checked by our team", facts.verification],
    ["Activity", facts.activity],
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:py-14">
      <Link href={contact ? "/contacts" : "/candidates"} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">← {contact ? "Back to unlocked contacts" : "Back to search"}</Link>
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="sm:p-8">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="user" className="h-7 w-7" /></span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{contact ? contact.fullName : `Worker ${workerRef(candidate.id)}`}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{redactContact(candidate.headline) ?? "Worker profile"}</h1>
              <p className="mt-1 text-sm text-slate-600">
                {hireTypeLabels[candidate.workType].worker} · {candidate.user.city ?? "Location not set"}
                {candidate.experienceYears !== null ? ` · ${candidate.experienceYears} ${candidate.experienceYears === 1 ? "year" : "years"} of experience` : ""}
              </p>
            </div>
          </div>
          <div className="mt-5"><WorkerBadges candidate={candidate} signals={signals.get(id)} now={now} /></div>
          {candidate.skills.length ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-slate-950">Skills</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {candidate.skills.map((skill) => <span key={skill} className="rounded-full bg-surface-sunken px-3 py-1.5 text-sm font-medium text-slate-700">{redactContact(skill)}</span>)}
              </div>
            </section>
          ) : null}
          {candidate.summary ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-slate-950">Experience and background</h2>
              <p className="mt-3 whitespace-pre-line leading-7 text-slate-700">{redactContact(candidate.summary)}</p>
            </section>
          ) : null}
          <section className="mt-8">
            <h2 className="text-lg font-semibold text-slate-950">Details</h2>
            <dl className="mt-3 divide-y divide-slate-100 text-sm">
              {rows.filter((row): row is [string, string] => row[1] !== null).map(([label, value]) => (
                <div key={label} className="grid gap-1 py-2.5 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <dt className="font-medium text-slate-500">{label}</dt>
                  <dd className="text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs leading-5 text-slate-500">Availability, pay and preferences are what the worker told us. A “checked” badge means our team reviewed it by hand.</p>
          </section>
          {portfolio.length ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-slate-950">Portfolio</h2>
              {photos.length ? (
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {photos.map((item) => (
                    <li key={item.id} className="overflow-hidden rounded-xl border border-line">
                      <a href={`/candidates/${id}/portfolio/${item.id}`} target="_blank" rel="noopener noreferrer">
                        {/* Served by an authorised route with no caching, so the plain element is used on purpose. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/candidates/${id}/portfolio/${item.id}`} alt={redactContact(item.label) ?? "Portfolio photograph"} loading="lazy" className="aspect-[4/3] w-full bg-surface-sunken object-cover" />
                      </a>
                      <div className="p-3">
                        <p className="text-sm font-semibold text-slate-900">{redactContact(item.label)}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{documentCategoryLabels[item.category]}{item.trade ? ` · ${redactContact(item.trade)}` : ""}</p>
                        {item.description ? <p className="mt-1.5 text-xs leading-5 text-slate-600">{redactContact(item.description)}</p> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {files.length ? (
                <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-line">
                  {files.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{redactContact(item.label)}</span>
                        <span className="block text-xs text-slate-500">{documentCategoryLabels[item.category]}{item.trade ? ` · ${redactContact(item.trade)}` : ""}</span>
                      </span>
                      <a href={`/candidates/${id}/portfolio/${item.id}`} className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download</a>
                    </li>
                  ))}
                </ul>
              ) : null}
              {!contact ? <p className="mt-2 text-xs leading-5 text-slate-500">The worker may share more documents with employers who unlock their contact details.</p> : null}
            </section>
          ) : null}
          <p className="mt-8 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Profile updated {formatDate(candidate.updatedAt)} · {facts.freshness}.{contact ? "" : " The worker's name and contact details are shown after you unlock them."}</p>
        </Card>
        <div className="space-y-6">
          <UnlockPanel profileId={candidate.id} unlock={unlock} contact={contact} payOnline={onlinePaymentEnabled()} paymentInstructions={process.env.PAYMENT_INSTRUCTIONS?.trim()} workType={candidate.workType} fee={fee} replaceable={replaceable} />
          <Card className="p-5">
            <h2 className="text-base font-semibold text-slate-950">Your shortlist</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Saved workers, folders and notes are private to your account. The worker is not told.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <SaveWorkerButton profileId={candidate.id} saved={Boolean(saved)} />
              <Link href={`/candidates/compare?ids=${candidate.id}`} className="text-sm font-semibold text-brand hover:underline">Compare</Link>
            </div>
            {saved && folders ? (
              <ActionForm action={moveWorkerAction} className="mt-4">
                <input type="hidden" name="profileId" value={candidate.id} />
                <label className="block">
                  <span className={labelClass}>Folder</span>
                  <select name="folderId" defaultValue={saved.folderId ?? ""} className={inputClass}>
                    <option value="">No folder</option>
                    {folders.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
                  </select>
                </label>
                <SubmitButton variant="secondary" className="mt-3 min-h-10 px-4">Move</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
          {canNote ? (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-slate-950">Private notes</h2>
              <ActionForm action={addNoteAction} resetOnSuccess className="mt-3">
                <input type="hidden" name="profileId" value={candidate.id} />
                <label className="block">
                  <span className="sr-only">New note</span>
                  <textarea name="body" required rows={3} maxLength={NOTE_MAX} placeholder="e.g. Called on Monday, free from next week" className={inputClass} />
                </label>
                <SubmitButton variant="secondary" className="mt-3 min-h-10 px-4">Add note</SubmitButton>
              </ActionForm>
              {notes.length ? (
                <ul className="mt-4 space-y-3">
                  {notes.map((note) => (
                    <li key={note.id} className="rounded-lg border border-line bg-surface-muted p-3">
                      <p className="whitespace-pre-line text-sm leading-6 text-slate-800">{note.body}</p>
                      <div className="mt-1 flex items-center justify-between gap-3">
                        <span className="text-xs text-slate-500">{formatDate(note.createdAt, true)}</span>
                        <ActionForm action={deleteNoteAction}>
                          <input type="hidden" name="noteId" value={note.id} />
                          <input type="hidden" name="profileId" value={candidate.id} />
                          <button type="submit" className="text-xs font-semibold text-rose-700 hover:underline">Delete</button>
                        </ActionForm>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ) : null}
          <p className="px-1 text-xs leading-5 text-slate-500">Something wrong with this profile? <Link href={`/reports?worker=${candidate.id}`} className="font-semibold text-brand hover:underline">Report it to our team</Link>.</p>
        </div>
      </div>
    </main>
  );
}
