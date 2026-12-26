import type { Metadata } from "next";
import Link from "next/link";
import { cancelUnlock } from "@/app/actions/unlocks";
import { ActionForm, ConfirmSubmitButton } from "@/components/action-form";
import { ContactActions } from "@/components/contact-actions";
import { Badge, Card, EmptyState, Icon, Notice, PageHeader, StatTile, buttonClass } from "@/components/ui";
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
    <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Hiring" title="Unlocked contacts" description="Workers whose contact details you have unlocked. Call or message them directly; wages and terms are between you and the worker." action={<Link href="/candidates" className={buttonClass.primary}><Icon name="search" />Find workers</Link>} />
      {notice ? <Notice tone={notice.tone} title={notice.title} className="mb-6 max-w-3xl">{notice.text}</Notice> : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatTile label="Contacts unlocked" value={unlocked.length.toLocaleString()} />
        <StatTile label="Awaiting confirmation" value={waiting.length.toLocaleString()} hint="Transfer payments our team is checking" />
        <div className="col-span-2 sm:col-span-1"><StatTile label="Service fees paid" value={formatPKR(spent)} /></div>
      </div>

      {waiting.length || rejected.length ? (
        <Card className="mt-6">
          <h2 className="text-lg font-semibold text-slate-950">Requests</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {[...waiting, ...rejected].map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {item.profile ? <Link href={`/candidates/${item.profile.id}`} className="hover:text-brand">{redactContact(item.profile.headline) ?? "Worker profile"} · {workerRef(item.profile.id)}</Link> : "Worker"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {hireTypeLabels[item.hireType].name} · {formatPKR(item.amount)} · requested {formatDate(item.createdAt)}
                    {item.requestedReference ? ` · reference ${item.requestedReference}` : ""}
                  </p>
                  {item.status === "REJECTED" && item.reviewNote ? <p className="mt-1 text-xs text-rose-700">Not confirmed: {item.reviewNote}</p> : null}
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
        </Card>
      ) : null}

      <section className="mt-6">
        {unlocked.length ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {unlocked.map((item) => (
              <Card key={item.id} className="flex flex-col">
                <p data-unlocked-contact className="text-xs font-semibold uppercase tracking-wider text-slate-500">{hireTypeLabels[item.hireType].worker} · {item.replacesId ? "Free replacement" : formatPKR(item.amount)}</p>
                <h2 className="mt-1.5 text-lg font-semibold text-slate-950">{item.contact!.fullName}</h2>
                <p className="text-sm text-slate-600">{redactContact(item.profile?.headline) ?? "Worker"}{item.contact!.city ? ` · ${item.contact!.city}` : ""}</p>
                <ul className="mt-4 space-y-2.5 text-sm">
                  <li className="flex items-center gap-2.5"><Icon name="phone" className="h-4 w-4 text-slate-400" />{item.contact!.phone ? <a href={`tel:${item.contact!.phone}`} className="font-semibold text-brand hover:underline">{item.contact!.phone}</a> : <span className="text-slate-500">No mobile number on file</span>}</li>
                  <li className="flex items-center gap-2.5"><Icon name="mail" className="h-4 w-4 text-slate-400" /><a href={`mailto:${item.contact!.email}`} className="break-all font-semibold text-brand hover:underline">{item.contact!.email}</a></li>
                  {item.contact!.cvFileName && item.profile ? <li className="flex items-center gap-2.5"><Icon name="file" className="h-4 w-4 text-slate-400" /><a href={`/contacts/${item.profile.id}/cv`} className="font-semibold text-brand hover:underline">Download CV</a></li> : null}
                </ul>
                <ContactActions phone={item.contact!.phone} email={item.contact!.email} />
                {item.replacementReason ? <p className="mt-3 text-xs leading-5 text-slate-500">Replacement reason: {item.replacementReason}</p> : null}
                {item.replacementsLeft !== null ? <p data-replacements-left className="mt-3 text-xs font-medium text-slate-600">{item.replacementsLeft ? `${item.replacementsLeft} free ${item.replacementsLeft === 1 ? "replacement" : "replacements"} left for this hiring. To use one, open the new worker's profile.` : "Both free replacements used. Another worker is a new hiring."}</p> : null}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-xs text-slate-500">
                  <span>Unlocked {formatDate(item.unlockedAt)}</span>
                  {item.profile ? <Link href={`/candidates/${item.profile.id}`} className="font-semibold text-brand hover:underline">View profile</Link> : null}
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState title="No contacts unlocked yet" description="Search for workers, open a profile and unlock the contact details of the person you want to hire." href="/candidates" cta="Find workers" />
        )}
      </section>
    </main>
  );
}
