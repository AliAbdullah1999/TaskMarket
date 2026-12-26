import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { addNoteAction, deleteNoteAction, moveWorkerAction } from "@/app/actions/saved";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SaveWorkerButton } from "@/components/save-worker";
import { UnlockPanel } from "@/components/unlock-panel";
import { Badge, Card, Icon, buttonClass, buttonSize, inputClass, labelClass } from "@/components/ui";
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
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 lg:py-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <Link href={contact ? "/contacts" : "/candidates"} className="inline-flex min-h-10 items-center font-semibold text-brand hover:underline">{contact ? "Unlocked contacts" : "Find workers"}</Link>
        <span aria-hidden="true">/</span>
        <span className="font-mono text-[13px]">Worker {workerRef(candidate.id)}</span>
      </nav>
      <div className="mt-3 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_368px]">
        <Card className="!p-0">
          <header className="p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-sm font-medium text-slate-600">{contact ? contact.fullName : <span className="inline-flex items-center gap-1.5"><Icon name="lock" className="text-slate-400" />Name shown after unlock</span>}</p>
              <Badge tone={candidate.workType === "SALARIED" ? "blue" : "slate"}>{hireTypeLabels[candidate.workType].worker}</Badge>
            </div>
            <h1 className="mt-2 text-[26px] font-semibold leading-tight tracking-tight text-slate-950 sm:text-[30px]">{redactContact(candidate.headline) ?? "Worker profile"}</h1>
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[15px] text-slate-700">
              <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="text-slate-400" />{candidate.user.city ?? "Location not set"}</span>
              {candidate.experienceYears !== null ? <span className="inline-flex items-center gap-1.5"><Icon name="briefcase" className="text-slate-400" />{candidate.experienceYears} {candidate.experienceYears === 1 ? "year" : "years"} of experience</span> : null}
            </p>
            <div className="mt-4"><WorkerBadges candidate={candidate} signals={signals.get(id)} now={now} /></div>
          </header>
          <div className="px-5 pb-5 sm:px-7 sm:pb-7">
          {candidate.skills.length ? (
            <section className="border-t border-line pt-6">
              <h2 className="text-base font-semibold text-slate-950">Skills</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {candidate.skills.map((skill) => <span key={skill} className="rounded-md bg-surface-sunken px-2.5 py-1 text-sm font-medium text-slate-700">{redactContact(skill)}</span>)}
              </div>
            </section>
          ) : null}
          {candidate.summary ? (
            <section className="mt-6 border-t border-line pt-6">
              <h2 className="text-base font-semibold text-slate-950">Experience and background</h2>
              <p className="mt-3 max-w-prose whitespace-pre-line text-[15px] leading-7 text-slate-700">{redactContact(candidate.summary)}</p>
            </section>
          ) : null}
          <section className="mt-6 border-t border-line pt-6">
            <h2 className="text-base font-semibold text-slate-950">Details</h2>
            <dl className="mt-2 grid gap-x-8 text-sm sm:grid-cols-2">
              {rows.filter((row): row is [string, string] => row[1] !== null).map(([label, value]) => (
                <div key={label} className="border-b border-line py-3">
                  <dt className="text-[13px] font-medium text-slate-500">{label}</dt>
                  <dd className="mt-0.5 text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] leading-5 text-slate-500">Availability, pay and preferences are what the worker told us. A “checked” badge means our team reviewed it by hand.</p>
          </section>
          {portfolio.length ? (
            <section className="mt-6 border-t border-line pt-6">
              <h2 className="text-base font-semibold text-slate-950">Portfolio</h2>
              {photos.length ? (
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {photos.map((item) => (
                    <li key={item.id} className="overflow-hidden rounded-2xl border border-line">
                      <a href={`/candidates/${id}/portfolio/${item.id}`} target="_blank" rel="noopener noreferrer">
                        {/* Served by an authorised route with no caching, so the plain element is used on purpose. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/candidates/${id}/portfolio/${item.id}`} alt={redactContact(item.label) ?? "Portfolio photograph"} loading="lazy" className="aspect-[4/3] w-full bg-surface-sunken object-cover" />
                      </a>
                      <div className="p-3">
                        <p className="text-sm font-semibold text-slate-900">{redactContact(item.label)}</p>
                        <p className="mt-0.5 text-[13px] text-slate-500">{documentCategoryLabels[item.category]}{item.trade ? ` · ${redactContact(item.trade)}` : ""}</p>
                        {item.description ? <p className="mt-1.5 text-[13px] leading-5 text-slate-600">{redactContact(item.description)}</p> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {files.length ? (
                <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
                  {files.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{redactContact(item.label)}</span>
                        <span className="block text-[13px] text-slate-500">{documentCategoryLabels[item.category]}{item.trade ? ` · ${redactContact(item.trade)}` : ""}</span>
                      </span>
                      <a href={`/candidates/${id}/portfolio/${item.id}`} className={`${buttonClass.secondary} ${buttonSize.sm}`}>Download</a>
                    </li>
                  ))}
                </ul>
              ) : null}
              {!contact ? <p className="mt-2 text-[13px] leading-5 text-slate-500">The worker may share more documents with employers who unlock their contact details.</p> : null}
            </section>
          ) : null}
          <p className="mt-6 border-t border-line pt-4 text-[13px] leading-5 text-slate-500">Profile updated {formatDate(candidate.updatedAt)} · {facts.freshness}.{contact ? "" : " The worker's name and contact details are shown after you unlock them."}</p>
          </div>
        </Card>
        <div className="space-y-5 lg:sticky lg:top-24">
          <UnlockPanel profileId={candidate.id} unlock={unlock} contact={contact} payOnline={onlinePaymentEnabled()} paymentInstructions={process.env.PAYMENT_INSTRUCTIONS?.trim()} workType={candidate.workType} fee={fee} replaceable={replaceable} />
          <Card className="p-5">
            <h2 className="text-base font-semibold text-slate-950">Your shortlist</h2>
            <p className="mt-1 text-[13px] leading-5 text-slate-500">Saved workers, folders and notes are private to your account. The worker is not told.</p>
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
                        <span className="text-[13px] text-slate-500">{formatDate(note.createdAt, true)}</span>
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
          <p className="px-1 text-[13px] leading-5 text-slate-500">Something wrong with this profile? <Link href={`/reports?worker=${candidate.id}`} className="font-semibold text-brand hover:underline">Report it to our team</Link>.</p>
        </div>
      </div>
    </main>
  );
}
