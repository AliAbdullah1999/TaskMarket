import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { updateCandidateProfile, updateEmployerProfile } from "@/app/actions/profiles";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CvUpload } from "@/components/cv-upload";
import { AvailabilityCard, FreshnessCard, WorkerPreferenceFields } from "@/components/worker-profile-sections";
import { Badge, CompanyMark, Field, FormSection, Icon, Notice, PageHeader, Panel, buttonClass, inputClass, labelClass, linkClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { APP_NAME, TRADE_EXAMPLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { redactContact } from "@/lib/redact";
import { formatFileSize, getCvSummary } from "@/lib/services/cv";
import { getCompleteness } from "@/lib/services/freshness";
import { EMPLOYER_KINDS } from "@/lib/services/profiles";
import { hireTypeLabels } from "@/lib/services/unlocks";

export const metadata: Metadata = { title: "Profile" };

const choiceCard = "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-slate-300 bg-surface p-4 text-sm hover:border-brand has-checked:border-brand has-checked:bg-brand-soft has-checked:ring-1 has-checked:ring-brand";

/** The parts of the worker's profile page, in page order, for the jump links under the heading. */
const WORKER_SECTIONS = [
  ["work", "Your work"],
  ["pay", "Pay"],
  ["place", "Where and when"],
  ["education", "Education"],
  ["visibility", "Visibility"],
  ["availability", "Availability"],
  ["cv", "CV"],
] as const;

export default async function ProfilePage(props: PageProps<"/profile">) {
  const user = await requireUser();
  const { welcome } = await props.searchParams;
  if (user.userType === "ADMIN") redirect("/admin");
  if (user.userType !== "CANDIDATE" && user.userType !== "EMPLOYER") redirect("/dashboard");

  if (user.userType === "CANDIDATE") {
    const [profile, cv, completeness] = await Promise.all([
      prisma.candidateProfile.findUnique({ where: { userId: user.id } }),
      getCvSummary(user.id),
      getCompleteness(user.id),
    ]);
    const shown = profile?.isPublic ?? true;
    return (
      <main className={`${workspaceMain} max-w-7xl`}>
        <PageHeader
          eyebrow="My profile"
          title="Your skills and experience"
          description="This is what employers see when they search for workers. Keep it current so the right employer can find you."
          action={<Badge tone={shown ? "green" : "slate"}>{shown ? "Shown to employers" : "Hidden from employers"}</Badge>}
        />
        {welcome ? <Notice tone="success" title={`Welcome to ${APP_NAME}!`} className="mb-6">Your account is ready. Add your skills and experience so employers who need them can find you. You do not need to do anything else: an employer who chooses you will contact you directly.</Notice> : null}
        <nav aria-label="Sections of your profile" className="-mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex w-max gap-2">
            {WORKER_SECTIONS.map(([id, label]) => (
              <li key={id}><a href={`#${id}`} className="inline-flex min-h-9 items-center rounded-lg border border-brand-soft-strong bg-surface px-3.5 text-[13px] font-semibold text-brand-deep hover:border-brand hover:bg-brand-soft">{label}</a></li>
            ))}
          </ul>
        </nav>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            <ActionForm action={updateCandidateProfile} className="space-y-6">
              <FormSection step={1} id="work" title="Your work" description="Employers search by trade and skill, so this part decides who finds you.">
                <Field label="What you do" hint="Your trade or job, the way an employer would search for it. For example: Electrician, Driver, Accountant.">
                  <input name="headline" maxLength={120} list="trade-suggestions" defaultValue={profile?.headline ?? ""} placeholder="e.g. Electrician" className={inputClass} />
                  <datalist id="trade-suggestions">
                    {TRADE_EXAMPLES.map((trade) => <option key={trade} value={trade} />)}
                  </datalist>
                </Field>
                <fieldset>
                  <legend className={labelClass}>Kind of work you want</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {([["DAILY_WAGE", "Daily-wage or task work", "Paid by the day or by the job"], ["SALARIED", "Salaried job", "Regular work with a monthly salary"]] as const).map(([value, title, detail]) => (
                      <label key={value} className={choiceCard}>
                        <input type="radio" name="workType" value={value} required defaultChecked={(profile?.workType ?? "DAILY_WAGE") === value} className="mt-1 h-4 w-4 accent-brand" />
                        <span><strong className="block text-slate-900">{title}</strong><span className="text-slate-600">{detail}</span></span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-500">Employers looking for this kind of worker will find you.</p>
                </fieldset>
                <Field label="Skills" hint="Separate skills with commas, for example: house wiring, solar panels, UPS repair. Up to 20 skills.">
                  <input name="skills" maxLength={1000} defaultValue={profile?.skills.join(", ") ?? ""} placeholder="e.g. house wiring, solar panels" className={inputClass} />
                </Field>
                <Field label="Years of experience" hint="A number from 0 to 60" className="max-w-xs">
                  <input name="experienceYears" type="number" inputMode="numeric" min="0" max="60" defaultValue={profile?.experienceYears ?? ""} className={inputClass} />
                </Field>
                <Field label="About your work" hint="The kind of work you have done and what you are good at. Do not write your phone number or email here: it is hidden from employers.">
                  <textarea name="summary" rows={5} maxLength={2000} defaultValue={profile?.summary ?? ""} className={inputClass} />
                </Field>
              </FormSection>
              <WorkerPreferenceFields profile={profile} />
              <FormSection step={5} id="visibility" title="Who can see your profile" description="You decide whether you appear in the worker search.">
                <label className={`${choiceCard} leading-6 text-slate-700`}>
                  <input type="checkbox" name="isPublic" defaultChecked={shown} className="mt-1 h-4 w-4 accent-brand" />
                  <span><strong className="block text-slate-900">Show my profile to employers</strong>Employers see your skills, experience and city, never your name, phone or email, until they pay to unlock your contact details. Untick this to stop appearing in the search.</span>
                </label>
              </FormSection>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-soft-strong bg-brand-soft px-5 py-4 sm:px-6">
                <p className="text-sm leading-6 text-slate-700">Parts 1 to 5 are saved together.</p>
                <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
              </div>
            </ActionForm>
            <AvailabilityCard profile={profile} />
            <Panel id="cv" icon="file" title="Your CV" description="Optional. Only an employer who has unlocked your contact details can download it. It is never shown in the search.">
              <CvUpload cv={cv ? { fileName: cv.fileName, size: formatFileSize(cv.sizeBytes), uploaded: formatDate(cv.updatedAt) } : null} />
            </Panel>
            <Panel icon="shield" title="Portfolio and checks" description="Optional ways to show more of your work.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-line p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name="image" className="text-brand" />Portfolio</p>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-600">Photographs of work you did and of your certificates. You choose which ones employers can see.</p>
                  <Link href="/portfolio" className={`${buttonClass.secondary} mt-3 !min-h-10`}>Open my portfolio</Link>
                </div>
                <div className="rounded-lg border border-line p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon name="shield" className="text-brand" />Checks by our team</p>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-600">Ask a person on our team to check your identity, mobile number, a skill or your experience. A badge appears only after a check is approved.</p>
                  <Link href="/verification" className={`${buttonClass.secondary} mt-3 !min-h-10`}>Ask for a check</Link>
                </div>
              </div>
            </Panel>
          </div>
          <aside className="space-y-5 xl:sticky xl:top-24">
            <FreshnessCard profile={profile} steps={completeness.steps} score={completeness.score} />
            <Panel title="What employers see" description="Before anyone unlocks your contact" flush>
              <div className="p-5">
                <p className="text-base font-semibold text-slate-950">{redactContact(profile?.headline) || "What you do"}</p>
                <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-slate-600">
                  <span className="inline-flex items-center gap-1"><Icon name="pin" className="h-3.5 w-3.5 text-slate-400" />{user.city ?? "City not set"}</span>
                  {profile ? <span className="inline-flex items-center gap-1"><Icon name="clock" className="h-3.5 w-3.5 text-slate-400" />{hireTypeLabels[profile.workType].worker}</span> : null}
                </p>
                <p className="mt-3 line-clamp-4 whitespace-pre-line text-[13px] leading-5 text-slate-600">{redactContact(profile?.summary) || "Add a short summary to introduce your experience to employers."}</p>
                {profile?.skills.length ? <ul className="mt-3 flex flex-wrap gap-1.5">{profile.skills.slice(0, 6).map((skill) => <li key={skill} className="rounded-md bg-brand-soft px-2 py-1 text-xs font-medium text-brand-deep">{redactContact(skill)}</li>)}</ul> : null}
              </div>
              <div className="flex gap-2.5 border-t border-brand-soft-strong bg-brand-soft px-5 py-3.5">
                <Icon name="lock" className="mt-0.5 text-brand" />
                <p className="text-[13px] leading-5 text-slate-700">Your name, phone, email and CV are shown only to an employer who unlocks your contact details.</p>
              </div>
              <p className="border-t border-line px-5 py-3 text-[13px] leading-5 text-slate-600">Signed in as <span className="font-medium text-slate-900">{user.fullName}</span>. <Link href="/account" className="font-semibold text-brand hover:underline">Change your name, city or phone</Link></p>
            </Panel>
          </aside>
        </div>
      </main>
    );
  }

  const profile = await prisma.employerProfile.findUnique({ where: { userId: user.id } });
  const companyName = profile?.companyName ?? user.businessName ?? "";
  return (
    <main className={`${workspaceMain} max-w-7xl`}>
      <PageHeader eyebrow="Company profile" title="Your organization" description="These details are for your own account and our records. They are not shown to workers or to other employers." />
      {welcome ? <Notice tone="success" title={`Welcome to ${APP_NAME}!`} className="mb-6">Your employer account is ready. Choose a plan to start searching for workers.</Notice> : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <ActionForm action={updateEmployerProfile} className="min-w-0 space-y-6">
          <FormSection id="organization" title="Organization details" description="The name on your receipts and on your records with us.">
            <Field label="Company name">
              <input name="companyName" required minLength={2} maxLength={120} defaultValue={companyName} className={inputClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Industry">
                <input name="industry" maxLength={100} defaultValue={profile?.industry ?? ""} className={inputClass} />
              </Field>
              <Field label="Website" hint="Use the full https:// address">
                <input name="website" type="url" placeholder="https://example.com" defaultValue={profile?.website ?? ""} className={inputClass} />
              </Field>
            </div>
            <Field label="You hire as" hint="Individuals and small employers are welcome. This is used when you ask for the business verification." className="max-w-sm">
              <select name="employerKind" defaultValue={profile?.employerKind ?? "INDIVIDUAL"} className={inputClass}>
                {EMPLOYER_KINDS.map((kind) => <option key={kind} value={kind}>{kind === "INDIVIDUAL" ? "An individual or household" : "A registered business"}</option>)}
              </select>
            </Field>
            <Field label="About the company">
              <textarea name="description" rows={6} maxLength={2000} defaultValue={profile?.description ?? ""} className={inputClass} />
            </Field>
          </FormSection>
          <div className="flex justify-end"><SubmitButton pendingLabel="Saving…">Save employer profile</SubmitButton></div>
        </ActionForm>
        <aside className="space-y-5 xl:sticky xl:top-24">
          <Panel title="On your records" description="Not shown to workers or other employers" flush>
            <div className="p-5">
              <div className="flex items-center gap-3">
                <CompanyMark name={companyName || user.fullName} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">{companyName || "Your company name"}</p>
                  <p className="mt-0.5 text-[13px] text-slate-500">{profile?.industry || "Industry not set"}</p>
                </div>
              </div>
              <p className="mt-4 line-clamp-5 text-[13px] leading-5 text-slate-600">{profile?.description || "A short description of your organization."}</p>
            </div>
            <div className="border-t border-line px-5 py-4">
              <Badge tone={profile?.verified ? "green" : "slate"}>{profile?.verified ? "Verified employer" : "Not verified yet"}</Badge>
              <p className="mt-2 text-[13px] leading-5 text-slate-600">{profile?.verified ? "Our team checked your details. Changing the name or the kind of employer withdraws the check." : "Verification is optional and done by our team."}</p>
              <Link href="/verification" className={`${linkClass} mt-2 !text-[13px]`}>Verification<Icon name="arrow-right" className="h-3.5 w-3.5" /></Link>
            </div>
          </Panel>
        </aside>
      </div>
    </main>
  );
}
