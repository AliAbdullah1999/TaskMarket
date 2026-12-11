import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  acceptSlotAction,
  cancelInterviewAction,
  completeInterviewAction,
  proposeInterviewAction,
  proposeOtherTimesAction,
  reportThreadMessage,
  sendThreadMessage,
} from "@/app/actions/conversations";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { ThreadRefresher } from "@/components/thread-refresher";
import { Badge, Card, Field, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { googleCalendarUrl, interviewModeLabels } from "@/lib/calendar";
import { applicationStatusGuidance, applicationStatusMeta, formatDate } from "@/lib/format";
import { OPEN_APPLICATION_STATUSES } from "@/lib/services/applications";
import { INTERVIEW_MODES, INTERVIEW_RULES, type InterviewView, getInterviewForCalendar, listInterviews } from "@/lib/services/interviews";
import { MESSAGE_MAX_LENGTH, REPORT_REASON_MAX, REPORT_REASON_MIN, type ThreadRole, getThread, markThreadRead } from "@/lib/services/messages";
import { toPktDateTimeInput } from "@/lib/time";

export const metadata: Metadata = { title: "Application" };

const interviewStatusMeta: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" }> = {
  PROPOSED: { label: "Waiting for a time", tone: "amber" },
  CONFIRMED: { label: "Confirmed", tone: "green" },
  COMPLETED: { label: "Completed", tone: "slate" },
  CANCELLED: { label: "Cancelled", tone: "red" },
};

/** Up to three date-and-time fields; the first is required. Times are entered in Pakistan time. */
function SlotFields({ min }: { min: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-slate-800">Times you can offer (Pakistan time)</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <input key={index} type="datetime-local" name="slots" min={min} required={index === 0} aria-label={`Proposed time ${index + 1}`} className={inputClass} />
        ))}
      </div>
      <p className="mt-1.5 text-xs text-slate-500">Offer one to three times. The other side picks one, or suggests different times.</p>
    </fieldset>
  );
}

/** A meeting link is shown as a link only when it is a plain https address. */
function Location({ value }: { value: string }) {
  const isLink = value.startsWith("https://") && !value.includes(" ");
  return isLink ? (
    <a href={value} target="_blank" rel="noopener noreferrer nofollow" className="break-all font-medium text-brand hover:underline">{value}</a>
  ) : (
    <span className="break-words">{value}</span>
  );
}

function CancelForm({ interviewId, label, title }: { interviewId: string; label: string; title: string }) {
  return (
    <ActionForm action={cancelInterviewAction} className="space-y-2">
      <input type="hidden" name="interviewId" value={interviewId} />
      <label className="sr-only" htmlFor={`reason-${interviewId}`}>Reason (optional)</label>
      <input id={`reason-${interviewId}`} name="reason" maxLength={INTERVIEW_RULES.reasonMax} placeholder="Reason (optional, shared with the other side)" className={inputClass} />
      <ConfirmSubmitButton title={title} message="The other side is emailed. The application itself is not affected." confirmLabel={label}>{label}</ConfirmSubmitButton>
    </ActionForm>
  );
}

async function InterviewPanel({
  interview,
  role,
  otherName,
  now,
  calendarUrl,
}: {
  interview: InterviewView;
  role: ThreadRole;
  otherName: string;
  now: Date;
  calendarUrl: string | null;
}) {
  const meta = interviewStatusMeta[interview.status];
  const myTurn = interview.status === "PROPOSED" && interview.awaiting === role;
  const min = toPktDateTimeInput(now);
  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {interviewModeLabels[interview.mode]} · {interview.durationMinutes} minutes
        </p>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      {interview.location ? <p className="mt-2 text-sm text-slate-700">Where: <Location value={interview.location} /></p> : null}
      {interview.note ? <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{interview.note}</p> : null}

      {interview.status === "PROPOSED" ? (
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {myTurn ? `Times suggested by ${otherName}` : `Times you suggested; waiting for ${otherName}`}
            </p>
            <ul className="mt-2 space-y-2">
              {interview.slots.map((slot) => (
                <li key={slot.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-muted px-3 py-2 text-sm text-slate-800">
                  <span>{formatDate(slot.startsAt, true)} <span className="text-xs text-slate-500">Pakistan time</span></span>
                  {myTurn && slot.startsAt > now ? (
                    <ActionForm action={acceptSlotAction}>
                      <input type="hidden" name="interviewId" value={interview.id} />
                      <input type="hidden" name="slotId" value={slot.id} />
                      <SubmitButton className="px-4 py-2" pendingLabel="Confirming…">Accept this time</SubmitButton>
                    </ActionForm>
                  ) : myTurn ? (
                    <span className="text-xs text-slate-500">Passed</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
          {myTurn ? (
            <details>
              <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-brand">None of these work? Suggest other times</summary>
              <ActionForm action={proposeOtherTimesAction} className="mt-2 space-y-3">
                <input type="hidden" name="interviewId" value={interview.id} />
                <SlotFields min={min} />
                <SubmitButton variant="secondary" pendingLabel="Sending…">Send these times</SubmitButton>
              </ActionForm>
            </details>
          ) : null}
          <details>
            <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-rose-700">{role === "CANDIDATE" ? "Decline the interview" : "Cancel the interview"}</summary>
            <div className="mt-2">
              <CancelForm interviewId={interview.id} label={role === "CANDIDATE" ? "Decline interview" : "Cancel interview"} title={role === "CANDIDATE" ? "Decline this interview?" : "Cancel this interview?"} />
            </div>
          </details>
        </div>
      ) : null}

      {interview.status === "CONFIRMED" && interview.scheduledAt ? (
        <div className="mt-4 space-y-4">
          <p className="text-base font-semibold text-slate-950">{formatDate(interview.scheduledAt, true)} <span className="text-xs font-normal text-slate-500">Pakistan time</span></p>
          <div className="flex flex-wrap gap-2">
            {calendarUrl ? (
              <a href={calendarUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Add to Google Calendar</a>
            ) : null}
            <a href={`/interviews/${interview.id}/calendar`} className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download calendar file</a>
          </div>
          {role === "EMPLOYER" && interview.scheduledAt <= now ? (
            <ActionForm action={completeInterviewAction}>
              <input type="hidden" name="interviewId" value={interview.id} />
              <SubmitButton pendingLabel="Saving…">Mark as completed</SubmitButton>
            </ActionForm>
          ) : null}
          <details>
            <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-rose-700">Cancel the interview</summary>
            <div className="mt-2"><CancelForm interviewId={interview.id} label="Cancel interview" title="Cancel this confirmed interview?" /></div>
          </details>
        </div>
      ) : null}

      {interview.status === "COMPLETED" && interview.scheduledAt ? <p className="mt-3 text-sm text-slate-600">Held on {formatDate(interview.scheduledAt, true)}.</p> : null}
      {interview.status === "CANCELLED" ? (
        <p className="mt-3 text-sm text-slate-600">
          Cancelled by {interview.cancelledBy === role ? "you" : otherName}
          {interview.scheduledAt ? `; it was set for ${formatDate(interview.scheduledAt, true)}` : ""}.
          {interview.cancelReason ? ` Reason: ${interview.cancelReason}` : ""}
        </p>
      ) : null}
    </div>
  );
}

export default async function ApplicationPage(props: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["CANDIDATE", "EMPLOYER"]);
  const { id } = await props.params;
  const thread = await getThread(user, id);
  // Not a participant, or no such application: the same "not found" either way.
  if (!thread) notFound();
  const now = new Date();
  const [interviews] = await Promise.all([listInterviews(id), markThreadRead(user, id, now)]);

  const { application, role, messages, blockedReason } = thread;
  const company = application.employer.employerProfile?.companyName ?? application.employer.fullName;
  const otherName = role === "EMPLOYER" ? application.candidate.fullName : company;
  const statusMeta = applicationStatusMeta[application.status];
  const current = interviews.find((interview) => interview.status === "PROPOSED" || interview.status === "CONFIRMED");
  const past = interviews.filter((interview) => interview !== current);
  const calendarEvent = current?.status === "CONFIRMED" ? await getInterviewForCalendar(user, current.id) : null;
  const canPropose = role === "EMPLOYER" && !current && OPEN_APPLICATION_STATUSES.includes(application.status) && application.candidate.status === "ACTIVE";

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:px-6 sm:py-10">
      <ThreadRefresher />
      <Link href={role === "EMPLOYER" ? `/applications?job=${application.job.id}` : "/applications"} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">
        ← {role === "EMPLOYER" ? "Applicants" : "My applications"}
      </Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-6">
        <div className="min-w-0">
          <p className="text-sm font-medium text-brand">{role === "EMPLOYER" ? "Applicant" : "Your application"}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{role === "EMPLOYER" ? application.candidate.fullName : application.job.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {role === "EMPLOYER" ? <>Applied for <Link href={`/jobs/${application.job.id}`} className="text-brand hover:underline">{application.job.title}</Link></> : company}
            {` · ${formatDate(application.createdAt)}`}
          </p>
          {role === "CANDIDATE" ? <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{applicationStatusGuidance[application.status]}</p> : null}
        </div>
        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
      </div>

      <div className="mt-6 space-y-6">
        <Card>
          <h2 className="text-lg font-bold text-slate-950">Interview</h2>
          <div className="mt-4 space-y-4">
            {current ? (
              <InterviewPanel interview={current} role={role} otherName={otherName} now={now} calendarUrl={calendarEvent ? googleCalendarUrl(calendarEvent) : null} />
            ) : canPropose ? (
              <ActionForm action={proposeInterviewAction} className="space-y-4">
                <input type="hidden" name="applicationId" value={application.id} />
                <p className="text-sm leading-6 text-slate-600">Invite {otherName} to interview. They are emailed and can accept a time, suggest others, or decline.</p>
                <SlotFields min={toPktDateTimeInput(now)} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Format">
                    <select name="mode" defaultValue="VIDEO" className={inputClass}>
                      {INTERVIEW_MODES.map((mode) => <option key={mode} value={mode}>{interviewModeLabels[mode]}</option>)}
                    </select>
                  </Field>
                  <Field label="Length">
                    <select name="durationMinutes" defaultValue="30" className={inputClass}>
                      {INTERVIEW_RULES.durations.map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                    </select>
                  </Field>
                </div>
                <Field label="Where" hint="Meeting link, phone number or address. Required for in-person interviews.">
                  <input name="location" maxLength={INTERVIEW_RULES.locationMax} className={inputClass} />
                </Field>
                <Field label="Note to the candidate" hint="Optional. Who they will meet, what to prepare.">
                  <textarea name="note" rows={3} maxLength={INTERVIEW_RULES.noteMax} className={inputClass} />
                </Field>
                <SubmitButton pendingLabel="Sending…">Propose interview</SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm leading-6 text-slate-600">
                {role === "CANDIDATE"
                  ? "No interview is scheduled. If the employer invites you, the proposed times will appear here and you will be emailed."
                  : "Interviews can be proposed while the application is still open."}
              </p>
            )}
            {past.length ? (
              <details>
                <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-brand">Earlier interviews ({past.length})</summary>
                <div className="mt-2 space-y-3">
                  {past.map((interview) => <InterviewPanel key={interview.id} interview={interview} role={role} otherName={otherName} now={now} calendarUrl={null} />)}
                </div>
              </details>
            ) : null}
          </div>
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-slate-950">Messages</h2>
          <p className="mt-1 text-sm text-slate-500">Private between you and {otherName}.</p>
          {messages.length ? (
            <ol className="mt-4 space-y-3">
              {messages.map((message) => (
                <li key={message.id} className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-6 ${message.mine ? "bg-emerald-50 text-slate-900" : "bg-surface-muted text-slate-900"}`}>
                    <p className="sr-only">{message.mine ? "You" : otherName}</p>
                    {message.removed ? (
                      <p className="italic text-slate-500">This message was removed by our team.</p>
                    ) : (
                      <p className="whitespace-pre-line break-words">{message.body}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(message.createdAt, true)}
                      {message.mine ? (message.seen ? " · Seen" : " · Sent") : ""}
                      {message.reported && !message.removed ? " · You reported this" : ""}
                    </p>
                    {!message.mine && !message.removed && !message.reported ? (
                      <details className="mt-1 text-xs">
                        <summary className="inline-flex min-h-8 cursor-pointer items-center font-medium text-slate-500 underline hover:text-slate-800">Report</summary>
                        <ActionForm action={reportThreadMessage} className="mt-1 space-y-2">
                          <input type="hidden" name="messageId" value={message.id} />
                          <label className="block text-slate-600">
                            What is wrong with this message? {otherName} is not told that you reported it.
                            <textarea name="reason" required rows={2} minLength={REPORT_REASON_MIN} maxLength={REPORT_REASON_MAX} className={`${inputClass} mt-1`} />
                          </label>
                          <SubmitButton variant="secondary" className="px-3 py-1.5" pendingLabel="Sending…">Send report</SubmitButton>
                        </ActionForm>
                      </details>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 text-sm text-slate-600">No messages yet.</p>
          )}
          {blockedReason ? (
            <p className="mt-4 rounded-lg bg-surface-muted px-3 py-2 text-sm text-slate-600">{blockedReason}</p>
          ) : (
            <ActionForm action={sendThreadMessage} resetOnSuccess className="mt-4 space-y-2">
              <input type="hidden" name="applicationId" value={application.id} />
              <label className="sr-only" htmlFor="message-body">Message to {otherName}</label>
              <textarea id="message-body" name="body" required rows={3} maxLength={MESSAGE_MAX_LENGTH} placeholder={`Write to ${otherName}`} className={inputClass} />
              <SubmitButton pendingLabel="Sending…">Send message</SubmitButton>
            </ActionForm>
          )}
        </Card>
      </div>
    </main>
  );
}
