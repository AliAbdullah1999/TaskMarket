import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { addNote, deleteNote, rateApplication } from "@/app/actions/applicants";
import { reconsiderApplication, updateApplicationStatus } from "@/app/actions/jobs";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AnswerList } from "@/components/screening";
import { Avatar, Badge, Icon, inputClass } from "@/components/ui";
import { NOTE_MAX_LENGTH } from "@/lib/services/applicant-review";
import { OPEN_APPLICATION_STATUSES } from "@/lib/services/applications";
import { applicationStatusMeta, formatDate } from "@/lib/format";
import { matchSkills, searchableText } from "@/lib/matching";

/**
 * Fields an employer may see for applicants to their own jobs. The email is shared
 * because the candidate applied to this employer (disclosed on the apply form);
 * phone numbers and other account data are never selected. The rating and notes are
 * the employer's own and appear in no candidate-facing query.
 */
export const APPLICANT_SELECT = {
  id: true,
  status: true,
  coverLetter: true,
  cvShared: true,
  screeningResult: true,
  autoRejectedAt: true,
  employerRating: true,
  createdAt: true,
  updatedAt: true,
  answers: {
    orderBy: { question: { position: "asc" } },
    select: { text: true, choices: true, knockoutFailed: true, question: { select: { prompt: true } } },
  },
  notes: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, createdAt: true } },
  // Names only. Each file is served by /applications/[id]/documents/[documentId].
  documents: { select: { document: { select: { id: true, label: true } } } },
  // The listing text is used on the server to show which profile skills it mentions.
  job: { select: { id: true, title: true, description: true, requirements: true } },
  candidate: {
    select: {
      fullName: true,
      email: true,
      city: true,
      // Only whether a CV exists and its name. The file is served by /applications/[id]/cv.
      candidateCv: { select: { fileName: true } },
      candidateProfile: { select: { headline: true, summary: true, skills: true, experienceYears: true } },
    },
  },
} satisfies Prisma.JobApplicationSelect;

export type Applicant = Prisma.JobApplicationGetPayload<{ select: typeof APPLICANT_SELECT }>;

const STARS = [1, 2, 3, 4, 5];

/** Small bordered links under an applicant's name: conversation, email and files. */
const chipClass = "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md border border-line bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-surface-muted";

/** Five star buttons: each one submits its own value, so rating works without client state. */
function Rating({ applicationId, rating, name }: { applicationId: string; rating: number | null; name: string }) {
  return (
    <ActionForm action={rateApplication} className="flex flex-wrap items-center">
      <input type="hidden" name="applicationId" value={applicationId} />
      <span className="sr-only">Your private rating for {name}</span>
      {STARS.map((star) => (
        <button
          key={star}
          type="submit"
          name="rating"
          value={star}
          aria-label={`Rate ${star} out of 5`}
          aria-pressed={rating === star}
          className={`h-8 w-7 text-xl leading-none hover:text-amber-600 ${rating !== null && star <= rating ? "text-amber-500" : "text-slate-300"}`}
        >
          ★
        </button>
      ))}
      {rating !== null ? (
        <button type="submit" name="rating" value="" className="ml-2 min-h-8 text-xs font-medium text-slate-500 underline hover:text-slate-700">Clear</button>
      ) : (
        <span className="ml-2 text-xs text-slate-400">Not rated</span>
      )}
    </ActionForm>
  );
}

function Notes({ application }: { application: Applicant }) {
  const fieldId = `note-${application.id}`;
  return (
    <div className="mt-3 rounded-lg border border-line p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Private notes</p>
      {application.notes.length ? (
        <ul className="mt-2 space-y-3">
          {application.notes.map((note) => (
            <li key={note.id}>
              <p className="whitespace-pre-line break-words leading-6 text-slate-800">{note.body}</p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>{formatDate(note.createdAt, true)}</span>
                <ActionForm action={deleteNote}>
                  <input type="hidden" name="noteId" value={note.id} />
                  <button type="submit" className="min-h-8 font-medium text-rose-700 underline hover:text-rose-800">Delete</button>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ActionForm action={addNote} resetOnSuccess className="mt-3 space-y-2">
        <input type="hidden" name="applicationId" value={application.id} />
        <label className="sr-only" htmlFor={fieldId}>Add a private note about {application.candidate.fullName}</label>
        <textarea
          id={fieldId}
          name="body"
          required
          maxLength={NOTE_MAX_LENGTH}
          rows={2}
          placeholder="Add a note. Only you can see notes; candidates never do."
          className={inputClass}
        />
        <SubmitButton variant="secondary" className="px-4 py-2" pendingLabel="Saving…">Add note</SubmitButton>
      </ActionForm>
    </div>
  );
}

/**
 * The employer's applicant rows. With `bulkFormId`, open applications get a checkbox
 * that belongs to that form (via the `form` attribute, since each row has forms of its own).
 */
export function ApplicantList({
  applications,
  showJob = false,
  bulkFormId,
  threads = {},
}: {
  applications: Applicant[];
  showJob?: boolean;
  bulkFormId?: string;
  /** Message counts per application, from getThreadSummaries. */
  threads?: Record<string, { total: number; unread: number }>;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {applications.map((application) => {
        const profile = application.candidate.candidateProfile;
        const meta = applicationStatusMeta[application.status];
        const canChange = OPEN_APPLICATION_STATUSES.includes(application.status);
        // Rejected by a knockout question as it was submitted, and not reconsidered since.
        const screenedOut = application.status === "REJECTED" && application.autoRejectedAt !== null;
        const noteCount = application.notes.length;
        const thread = threads[application.id];
        const skillMatches = profile?.skills.length ? matchSkills(profile.skills, searchableText(application.job.title, application.job.description, application.job.requirements)) : [];
        return (
          <li key={application.id} className="flex gap-3.5 px-5 py-5 sm:px-6">
            {bulkFormId ? (
              <div className="w-5 shrink-0 pt-2">
                {canChange ? (
                  <input
                    type="checkbox"
                    name="applicationIds"
                    value={application.id}
                    form={bulkFormId}
                    aria-label={`Select ${application.candidate.fullName}`}
                    className="h-4 w-4 accent-emerald-600"
                  />
                ) : null}
              </div>
            ) : null}
            <div className="hidden sm:block"><Avatar name={application.candidate.fullName} size="sm" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900">{application.candidate.fullName}</p>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    {screenedOut ? <Badge tone="slate">Screened out</Badge> : application.screeningResult === "FLAGGED" ? <Badge tone="amber">Flagged by screening</Badge> : null}
                  </div>
                  {profile?.headline ? <p className="mt-0.5 text-sm text-slate-700">{profile.headline}</p> : null}
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {application.candidate.city ?? "Location not set"}
                    {profile?.experienceYears != null ? ` · ${profile.experienceYears} ${profile.experienceYears === 1 ? "year" : "years"} experience` : ""}
                    {` · Applied ${formatDate(application.createdAt)}`}
                    {showJob ? <> · <Link href={`/jobs/${application.job.id}`} className="font-medium text-brand hover:underline">{application.job.title}</Link></> : null}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5 md:items-end">
                  {canChange ? (
                    <ActionForm action={updateApplicationStatus} className="flex items-center gap-2">
                      <input type="hidden" name="applicationId" value={application.id} />
                      <label className="sr-only" htmlFor={`status-${application.id}`}>Update status for {application.candidate.fullName}</label>
                      <select
                        id={`status-${application.id}`}
                        name="status"
                        defaultValue={application.status === "SUBMITTED" ? "REVIEWING" : application.status}
                        className={`${inputClass} w-auto min-w-36 py-2`}
                      >
                        <option value="REVIEWING">Under review</option>
                        <option value="SHORTLISTED">Shortlisted</option>
                        <option value="HIRED">Hired</option>
                        <option value="REJECTED">Not selected</option>
                      </select>
                      <SubmitButton variant="secondary" className="px-4 py-2" pendingLabel="Saving…">Update</SubmitButton>
                    </ActionForm>
                  ) : screenedOut ? (
                    <div className="flex flex-wrap items-center gap-3 md:justify-end">
                      <p className="text-xs leading-5 text-slate-500 md:text-right">Rejected by a knockout answer<br />{formatDate(application.autoRejectedAt)}</p>
                      <ActionForm action={reconsiderApplication}>
                        <input type="hidden" name="applicationId" value={application.id} />
                        <SubmitButton variant="secondary" className="px-4 py-2" pendingLabel="Saving…">Reconsider</SubmitButton>
                      </ActionForm>
                    </div>
                  ) : (
                    <p className="text-xs leading-5 text-slate-500 md:text-right">Final decision recorded<br />{formatDate(application.updatedAt)}</p>
                  )}
                  <Rating applicationId={application.id} rating={application.employerRating} name={application.candidate.fullName} />
                </div>
              </div>

              {skillMatches.length ? (
                <p className="mt-2 text-xs text-brand-strong">
                  <span className="font-semibold">Skills named in your listing:</span> {skillMatches.slice(0, 8).join(", ")}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link href={`/applications/${application.id}`} className={chipClass}>
                  <Icon name="message" className="h-3.5 w-3.5 text-slate-500" />
                  Messages and interview
                  {thread?.unread ? <span className="rounded-full bg-rose-600 px-1.5 py-px text-[11px] font-semibold text-white">{thread.unread} new</span> : thread?.total ? <span className="font-normal text-slate-500">({thread.total})</span> : null}
                </Link>
                <a href={`mailto:${application.candidate.email}`} className={chipClass} title="Email this applicant">
                  <Icon name="mail" className="h-3.5 w-3.5 text-slate-500" />
                  <span className="sr-only">Contact: </span>{application.candidate.email}
                </a>
                {application.cvShared && application.candidate.candidateCv && application.status !== "WITHDRAWN" ? (
                  <a href={`/applications/${application.id}/cv`} className={chipClass} title={`Download ${application.candidate.candidateCv.fileName}`}>
                    <Icon name="file" className="h-3.5 w-3.5 text-slate-500" />
                    CV<span className="sr-only">: download {application.candidate.candidateCv.fileName}</span>
                  </a>
                ) : null}
                {application.status !== "WITHDRAWN"
                  ? application.documents.map(({ document }) => (
                      <a key={document.id} href={`/applications/${application.id}/documents/${document.id}`} className={chipClass} title="Download this document">
                        <Icon name="file" className="h-3.5 w-3.5 text-slate-500" />
                        {document.label}
                      </a>
                    ))
                  : null}
              </div>

              <details className="group mt-2 text-sm text-slate-700">
                <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-brand hover:text-brand-strong [&::-webkit-details-marker]:hidden">
                  Details and notes{noteCount ? ` (${noteCount} ${noteCount === 1 ? "note" : "notes"})` : ""}
                  <Icon name="chevron-down" className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                {application.answers.length ? (
                  <div className="mt-2 rounded-lg bg-surface-muted p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Screening answers</p>
                    <AnswerList answers={application.answers} />
                  </div>
                ) : null}
                {application.coverLetter ? (
                  <div className="mt-2 rounded-lg bg-surface-muted p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cover letter</p>
                    <p className="mt-1 whitespace-pre-line leading-6">{application.coverLetter}</p>
                  </div>
                ) : null}
                {profile?.summary ? <p className="mt-3 whitespace-pre-line leading-6"><span className="font-semibold">Summary:</span> {profile.summary}</p> : null}
                {profile?.skills.length ? <p className="mt-2 leading-6"><span className="font-semibold">Skills:</span> {profile.skills.join(", ")}</p> : null}
                <Notes application={application} />
              </details>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
