import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { updateCandidateProfile, updateEmployerProfile } from "@/app/actions/profiles";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CvUpload } from "@/components/cv-upload";
import { AvailabilityCard, FreshnessCard, WorkerPreferenceFields } from "@/components/worker-profile-sections";
import { Avatar, Badge, Card, Field, Notice, PageHeader, inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { APP_NAME, TRADE_EXAMPLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatFileSize, getCvSummary } from "@/lib/services/cv";
import { getCompleteness } from "@/lib/services/freshness";
import { EMPLOYER_KINDS } from "@/lib/services/profiles";

export const metadata: Metadata = { title: "Profile" };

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
    return (
      <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
        <PageHeader eyebrow="My profile" title="Your skills and experience" description="This is what employers see when they search for workers. Keep it current so the right employer can find you." />
        {welcome ? <Notice tone="success" title={`Welcome to ${APP_NAME}!`} className="mb-6">Your account is ready. Add your skills and experience so employers who need them can find you. You do not need to do anything else: an employer who chooses you will contact you directly.</Notice> : null}
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-6">
          <ActionForm action={updateCandidateProfile} className="space-y-6 rounded-xl border border-line bg-surface shadow-card p-6 shadow-xs sm:p-8">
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
                  <label key={value} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-300 bg-surface p-4 text-sm has-checked:border-brand has-checked:bg-brand-soft has-checked:ring-1 has-checked:ring-brand">
                    <input type="radio" name="workType" value={value} required defaultChecked={(profile?.workType ?? "DAILY_WAGE") === value} className="mt-1 h-4 w-4 accent-brand" />
                    <span><strong className="block text-slate-900">{title}</strong><span className="text-slate-600">{detail}</span></span>
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">Employers looking for this kind of worker will find you.</p>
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
            <WorkerPreferenceFields profile={profile} />
            <label id="visibility" className="flex min-h-11 scroll-mt-24 items-start gap-3 rounded-lg border border-line bg-surface-muted p-4 text-sm leading-6 text-slate-700">
              <input type="checkbox" name="isPublic" defaultChecked={profile?.isPublic ?? true} className="mt-1 h-4 w-4 accent-brand" />
              <span><strong className="block text-slate-900">Show my profile to employers</strong>Employers see your skills, experience and city, never your name, phone or email, until they pay to unlock your contact details. Untick this to stop appearing in the search.</span>
            </label>
            <div className="flex justify-end"><SubmitButton>Save profile</SubmitButton></div>
          </ActionForm>
          <AvailabilityCard profile={profile} />
          <Card id="cv" className="sm:p-8">
            <h2 className="text-lg font-semibold text-slate-950">Your CV</h2>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">
              Adding a CV is optional. Only an employer who has unlocked your contact details can download it. It is never shown in the search.
            </p>
            <CvUpload cv={cv ? { fileName: cv.fileName, size: formatFileSize(cv.sizeBytes), uploaded: formatDate(cv.updatedAt) } : null} />
          </Card>
          <Card className="sm:p-8">
            <h2 className="text-lg font-semibold text-slate-950">Portfolio and verification</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Show photographs of your work and your certificates, and ask our team to check your identity, mobile number, skills and experience. Checked workers are easier for employers to trust.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/portfolio" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-900 hover:border-brand hover:text-brand">Open my portfolio</Link>
              <Link href="/verification" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-900 hover:border-brand hover:text-brand">Get verified</Link>
            </div>
          </Card>
          </div>
          <aside className="space-y-4 xl:sticky xl:top-24">
            <FreshnessCard profile={profile} steps={completeness.steps} score={completeness.score} />
            <Card className="p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Profile preview</p>
              <div className="mt-4 flex items-center gap-3">
                <Avatar name={user.fullName} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-950">{user.fullName}</p>
                  <p className="mt-1 text-xs text-slate-500">{user.city ?? "Location not set"}</p>
                </div>
              </div>
              <p className="mt-4 text-sm font-semibold text-slate-800">{profile?.headline || "What you do"}</p>
              <p className="mt-2 line-clamp-4 text-xs leading-5 text-slate-600">{profile?.summary || "Add a short summary to introduce your experience to employers."}</p>
              {profile?.skills.length ? <div className="mt-4 flex flex-wrap gap-1.5">{profile.skills.slice(0, 5).map((skill) => <span key={skill} className="rounded-full bg-surface-sunken px-2.5 py-1 text-[10px] font-medium text-slate-600">{skill}</span>)}</div> : null}
              <div className="mt-5 border-t border-slate-100 pt-4">
                <Badge tone={(profile?.isPublic ?? true) ? "green" : "slate"}>{(profile?.isPublic ?? true) ? "Visible to employers" : "Hidden from employers"}</Badge>
                <p className="mt-2 text-xs leading-5 text-slate-500">Your name, phone and email are shown only to an employer who unlocks your contact details.</p>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-4">
                <Link href="/account" className="text-xs font-semibold text-brand hover:underline">Change your name or city in Account settings →</Link>
              </div>
            </Card>
          </aside>
        </div>
      </main>
    );
  }

  const profile = await prisma.employerProfile.findUnique({ where: { userId: user.id } });
  return (
    <main className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Company profile" title="Your organization" description="These details are for your own account and our records. They are not shown to workers or to other employers." />
      {welcome ? <Notice tone="success" title={`Welcome to ${APP_NAME}!`} className="mb-6">Your employer account is ready. Choose a plan to start searching for workers.</Notice> : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <ActionForm action={updateEmployerProfile} className="space-y-6 rounded-xl border border-line bg-surface shadow-card p-6 shadow-xs sm:p-8">
          <Field label="Company name">
            <input name="companyName" required minLength={2} maxLength={120} defaultValue={profile?.companyName ?? user.businessName ?? ""} className={inputClass} />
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
          <div className="flex justify-end"><SubmitButton>Save employer profile</SubmitButton></div>
        </ActionForm>
        <aside className="xl:sticky xl:top-24">
          <Card className="p-5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Company preview</p>
            <span aria-hidden="true" className="mt-4 flex h-12 w-12 items-center justify-center rounded-lg bg-brand-soft text-lg font-semibold text-brand-ink">
              {(profile?.companyName ?? user.businessName ?? user.fullName).slice(0, 1).toUpperCase()}
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-950">{profile?.companyName ?? user.businessName ?? "Your company name"}</p>
            <p className="mt-1 text-xs text-slate-500">{profile?.industry || "Industry"}</p>
            <p className="mt-3 line-clamp-5 text-xs leading-5 text-slate-600">{profile?.description || "A short description of your organization."}</p>
            <div className="mt-4 border-t border-slate-100 pt-4">
              <Badge tone={profile?.verified ? "green" : "slate"}>{profile?.verified ? "Verified employer" : "Not verified yet"}</Badge>
              <p className="mt-2 text-xs leading-5 text-slate-500">{profile?.verified ? "Our team checked your details. Changing the name or the kind of employer withdraws the check." : "Verification is optional and done by our team."} <Link href="/verification" className="font-semibold text-brand hover:underline">Verification →</Link></p>
            </div>
          </Card>
        </aside>
      </div>
    </main>
  );
}
