import type { Metadata } from "next";
import Link from "next/link";
import { cancelUnlock } from "@/app/actions/unlocks";
import { ActionForm, ConfirmSubmitButton } from "@/components/action-form";
import { ContactActions } from "@/components/contact-actions";
import { Avatar, Badge, EmptyState, Icon, Notice, PageHeader, StatTile, buttonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDate, formatPKR } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { workerRef } from "@/lib/services/candidates";
import { hireTypeLabels, listUnlocks } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Unlocked contacts" };

const paymentNotices: Record<string, { tone: "success" | "warning" | "info"; title: string; text: string }> = {
  success: { tone: "success", title: "Payment received", text: "The worker's contact details are unlocked and listed below." },
  pending: { tone: "warning", title: "We have not received your payment yet", text: "If you completed the payment, it can take a few minutes to reach us; the contact details will appear here automatically. If you did not finish paying, open the worker's profile and try again. You are never charged twice for one attempt." },
  cancelled: { tone: "info", title: "Payment cancelled", text: "Nothing was charged. Open the worker's profile whenever you are ready." },
  unknown: { tone: "warning", title: "We could not find that payment", text: "Nothing was changed. If you paid and the contact details do not appear within a few minutes, contact support." },
};

export default async function ContactsPage(props: PageProps<"/contacts">) {
  const user = await requireUser(["EMPLOYER"]);
  const { payment } = await props.searchParams;
  const notice = typeof payment === "string" ? paymentNotices[payment] : undefined;
  const unlocks = await listUnlocks(user);
  const unlocked = unlocks.filter((item) => item.contact);
  const waiting = unlocks.filter((item) => item.status === "PENDING");
  const rejected = unlocks.filter((item) => item.status === "REJECTED");
  const spent = unlocked.reduce((sum, item) => sum + item.amount, 0);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader eyebrow="Hiring" title="Unlocked contacts" description="Workers whose contact details you have unlocked. Call or message them directly; wages and terms are between you and the worker." action={<Link href="/candidates" className={buttonClass.primary}><Icon name="search" />Find workers</Link>} />
      {notice ? <Notice tone={notice.tone} title={notice.title} className="mb-6 max-w-3xl">{notice.text}</Notice> : null}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatTile icon="phone" label="Contacts unlocked" value={unlocked.length.toLocaleString()} hint="Kept even after your plan ends" />
        <StatTile icon="clock" tone={waiting.length ? "attention" : "plain"} label="Payments being checked" value={waiting.length.toLocaleString()} hint="Transfers our team is confirming" />
        <div className="col-span-2 lg:col-span-1"><StatTile icon="wallet" label="Service fees paid" value={formatPKR(spent)} hint="Contact-unlock fees only" /></div>
      </div>

      {waiting.length || rejected.length ? (
        <section aria-labelledby="requests-heading" className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 id="requests-heading" className="text-base font-semibold text-slate-950">Payment requests</h2>
            <p className="mt-0.5 text-[13px] text-slate-500">Contact details open when a payment is confirmed.</p>
          </div>
          <ul className="divide-y divide-line">
            {[...waiting, ...rejected].map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.profile ? <Link href={`/candidates/${item.profile.id}`} className="hover:text-brand hover:underline">{redactContact(item.profile.headline) ?? "Worker profile"} · {workerRef(item.profile.id)}</Link> : "Worker"}
                  </p>
                  <p className="mt-0.5 text-[13px] text-slate-500">
                    {hireTypeLabels[item.hireType].name} · <span className="tabular-nums">{formatPKR(item.amount)}</span> · requested {formatDate(item.createdAt)}
                    {item.requestedReference ? ` · reference ${item.requestedReference}` : ""}
                  </p>
                  {item.status === "REJECTED" && item.reviewNote ? <p className="mt-1 text-[13px] text-rose-700">Not confirmed: {item.reviewNote}</p> : null}
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={item.status === "PENDING" ? "amber" : "red"}>{item.status === "PENDING" ? "Awaiting confirmation" : "Not confirmed"}</Badge>
                  {item.status === "PENDING" ? (
                    <ActionForm action={cancelUnlock}>
                      <input type="hidden" name="unlockId" value={item.id} />
                      <ConfirmSubmitButton title="Cancel this request?" message="Your request to unlock this worker will be withdrawn." confirmLabel="Cancel request">Cancel</ConfirmSubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="contacts-heading" className="mt-5">
        {unlocked.length ? (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <h2 id="contacts-heading" className="text-base font-semibold text-slate-950">Your contacts</h2>
              <p className="text-[13px] text-slate-500">Newest first</p>
            </div>
            <ul className="divide-y divide-line">
              {unlocked.map((item) => (
                <li key={item.id} className="grid gap-x-6 gap-y-4 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto] lg:items-start">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <Avatar name={item.contact!.fullName} size="md" />
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-slate-950">{item.contact!.fullName}</h3>
                      <p className="text-sm text-slate-600">{redactContact(item.profile?.headline) ?? "Worker"}{item.contact!.city ? ` · ${item.contact!.city}` : ""}</p>
                      <p data-unlocked-contact className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
                        <Badge tone="green">Unlocked</Badge>
                        <span>{hireTypeLabels[item.hireType].worker} · {item.replacesId ? "Free replacement" : formatPKR(item.amount)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-center gap-2.5"><Icon name="phone" className="text-slate-400" />{item.contact!.phone ? <a href={`tel:${item.contact!.phone}`} className="font-semibold tabular-nums text-brand hover:underline">{item.contact!.phone}</a> : <span className="text-slate-500">No mobile number on file</span>}</li>
                      <li className="flex items-center gap-2.5"><Icon name="mail" className="text-slate-400" /><a href={`mailto:${item.contact!.email}`} className="break-all font-semibold text-brand hover:underline">{item.contact!.email}</a></li>
                      {item.contact!.cvFileName && item.profile ? <li className="flex items-center gap-2.5"><Icon name="file" className="text-slate-400" /><a href={`/contacts/${item.profile.id}/cv`} className="font-semibold text-brand hover:underline">Download CV</a></li> : null}
                    </ul>
                    {item.replacementReason ? <p className="mt-3 text-[13px] leading-5 text-slate-500">Replacement reason: {item.replacementReason}</p> : null}
                    {item.replacementsLeft !== null ? <p data-replacements-left className="mt-3 text-[13px] font-medium leading-5 text-slate-600">{item.replacementsLeft ? `${item.replacementsLeft} free ${item.replacementsLeft === 1 ? "replacement" : "replacements"} left for this hiring. To use one, open the new worker's profile.` : "Both free replacements used. Another worker is a new hiring."}</p> : null}
                  </div>
                  <div className="flex flex-col gap-2 lg:items-end">
                    <ContactActions phone={item.contact!.phone} email={item.contact!.email} compact />
                    <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-slate-500">
                      <span>Unlocked {formatDate(item.unlockedAt)}</span>
                      {item.profile ? <Link href={`/candidates/${item.profile.id}`} className="font-semibold text-brand hover:underline">View profile</Link> : null}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <EmptyState title="No contacts unlocked yet" description="Search for workers, open a profile and unlock the contact details of the person you want to hire." href="/candidates" cta="Find workers" />
        )}
      </section>
    </main>
  );
}
