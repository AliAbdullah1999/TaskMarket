import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { UnlockPanel } from "@/components/unlock-panel";
import { Card, Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getEmployerAccess } from "@/lib/entitlements";
import { formatDate } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { getSearchableCandidate, workerRef } from "@/lib/services/candidates";
import { onlinePaymentEnabled } from "@/lib/services/payments";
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
    ? await prisma.candidateProfile.findUnique({ where: { id }, select: { id: true, headline: true, summary: true, skills: true, experienceYears: true, workType: true, updatedAt: true, user: { select: { city: true } } } })
    // A worker outside the plan's categories is not shown at all.
    : await getSearchableCandidate(id, access?.workTypes);
  // Hidden profiles and inactive accounts resolve to "not found" rather than revealing that they exist.
  if (!candidate) notFound();
  const unlock = await getUnlockForProfile(user, id);
  const fee = access && access.workTypes.includes(candidate.workType) ? access.fees[candidate.workType] : null;
  const replaceable = !contact && fee !== null && candidate.workType === "SALARIED" ? await listReplaceableHirings(user) : [];

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 sm:py-10">
      <Link href={contact ? "/contacts" : "/candidates"} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:text-brand-strong">← {contact ? "Back to unlocked contacts" : "Back to search"}</Link>
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="sm:p-8">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="user" className="h-7 w-7" /></span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{contact ? contact.fullName : `Worker ${workerRef(candidate.id)}`}</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">{redactContact(candidate.headline) ?? "Worker profile"}</h1>
              <p className="mt-1 text-sm text-slate-600">
                {hireTypeLabels[candidate.workType].worker} · {candidate.user.city ?? "Location not set"}
                {candidate.experienceYears !== null ? ` · ${candidate.experienceYears} ${candidate.experienceYears === 1 ? "year" : "years"} of experience` : ""}
              </p>
            </div>
          </div>
          {candidate.skills.length ? (
            <section className="mt-8">
              <h2 className="text-lg font-bold text-slate-950">Skills</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {candidate.skills.map((skill) => <span key={skill} className="rounded-full bg-surface-sunken px-3 py-1.5 text-sm font-medium text-slate-700">{redactContact(skill)}</span>)}
              </div>
            </section>
          ) : null}
          {candidate.summary ? (
            <section className="mt-8">
              <h2 className="text-lg font-bold text-slate-950">Experience and background</h2>
              <p className="mt-3 whitespace-pre-line leading-7 text-slate-700">{redactContact(candidate.summary)}</p>
            </section>
          ) : null}
          <p className="mt-8 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Profile updated {formatDate(candidate.updatedAt)}.{contact ? "" : " The worker's name and contact details are shown after you unlock them."}</p>
        </Card>
        <UnlockPanel profileId={candidate.id} unlock={unlock} contact={contact} payOnline={onlinePaymentEnabled()} paymentInstructions={process.env.PAYMENT_INSTRUCTIONS?.trim()} workType={candidate.workType} fee={fee} replaceable={replaceable} />
      </div>
    </main>
  );
}
