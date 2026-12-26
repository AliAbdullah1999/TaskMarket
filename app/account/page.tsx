import type { Metadata } from "next";
import Link from "next/link";
import { removeAccount, signOutAllDevices, updateAccount, updatePassword } from "@/app/actions/account";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { TwoStepSettings } from "@/components/two-step-settings";
import { Badge, Field, Icon, type IconName, PageHeader, Panel, buttonClass, inputClass, workspaceMain } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CITIES } from "@/lib/constants";
import { getTwoFactorState } from "@/lib/services/two-factor";
import { adminTwoFactorRequired } from "@/lib/two-factor-policy";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage(props: PageProps<"/account">) {
  const user = await requireUser();
  const params = await props.searchParams;
  const twoStep = await getTwoFactorState(user.id);
  const twoStepNotice = typeof params["two-step"] === "string" ? params["two-step"] : undefined;

  const sections: [string, IconName, string][] = [
    ["details", "user", "Personal details"],
    ["password", "key", "Password"],
    ["two-step", "shield", "Two-step sign-in"],
    ["sessions", "lock", "Signed-in devices"],
    ["data", "download", "Your data"],
    ...(user.userType !== "ADMIN" ? [["delete", "trash", "Delete account"] as [string, IconName, string]] : []),
  ];

  return (
    <main className={`${workspaceMain} max-w-6xl`}>
      <PageHeader eyebrow="Account" title="Account settings" description="Your sign-in and contact details. Your email and phone number are never shown in worker search." />
      <div className="grid items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Sections of account settings" className="-mx-4 overflow-x-auto px-4 lg:sticky lg:top-24 lg:mx-0 lg:overflow-visible lg:px-0">
          <ul className="flex w-max gap-2 lg:w-auto lg:flex-col lg:gap-1 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-2 lg:shadow-card">
            {sections.map(([id, icon, label]) => (
              <li key={id}>
                <a href={`#${id}`} className={`flex min-h-10 items-center gap-2.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-brand-soft hover:text-brand lg:border-0 ${id === "delete" ? "text-rose-700" : "text-slate-700"}`}><Icon name={icon} className={id === "delete" ? "text-rose-600" : "text-slate-500"} />{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
          <Panel id="details" icon="user" title="Personal details" description="Used on your account and, for workers, shown to an employer only after an unlock.">
            <ActionForm action={updateAccount} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name">
                  <input name="fullName" required minLength={2} maxLength={100} autoComplete="name" defaultValue={user.fullName} className={inputClass} />
                </Field>
                <Field label="Email" hint="Contact support to change the email you sign in with.">
                  <span className="relative block">
                    <input value={user.email} readOnly disabled className={`${inputClass} bg-surface-muted pr-32 text-slate-500`} />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2"><Badge tone={user.emailVerifiedAt ? "green" : "amber"}>{user.emailVerifiedAt ? "Confirmed" : "Not confirmed"}</Badge></span>
                  </span>
                </Field>
                <Field label="City">
                  <select name="city" required defaultValue={user.city ?? ""} className={inputClass}>
                    <option value="" disabled>Select city</option>
                    {CITIES.map((city) => <option key={city}>{city}</option>)}
                  </select>
                </Field>
                <Field label="Mobile number" hint={user.userType === "CANDIDATE" ? "Pakistani mobile, e.g. 03001234567. Shown only to an employer who unlocks your contact details." : "Optional. Pakistani mobile, e.g. 03001234567."}>
                  <input name="phone" type="tel" autoComplete="tel" required={user.userType === "CANDIDATE"} placeholder="03001234567" defaultValue={user.phone ?? ""} className={inputClass} />
                </Field>
              </div>
              <div className="flex justify-end border-t border-line pt-4"><SubmitButton pendingLabel="Saving…">Save details</SubmitButton></div>
            </ActionForm>
          </Panel>

          <Panel id="password" icon="key" title="Change password" description="Changing your password signs out all your other devices.">
            <ActionForm action={updatePassword} className="space-y-5" resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Current password">
                  <PasswordInput name="currentPassword" autoComplete="current-password" />
                </Field>
                <Field label="New password" hint="8+ characters with a letter and a number">
                  <PasswordInput name="newPassword" autoComplete="new-password" meter />
                </Field>
                <Field label="Confirm new password">
                  <PasswordInput name="confirmPassword" autoComplete="new-password" confirmOf="newPassword" />
                </Field>
              </div>
              <div className="flex justify-end border-t border-line pt-4"><SubmitButton pendingLabel="Updating…">Update password</SubmitButton></div>
            </ActionForm>
          </Panel>

          <TwoStepSettings state={twoStep} required={user.userType === "ADMIN" && adminTwoFactorRequired()} notice={twoStepNotice} />

          <Panel id="sessions" icon="lock" title="Signed-in devices" description="Signed in on a shared or lost device? End every session, including this one.">
            <ActionForm action={signOutAllDevices} className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-md text-sm leading-6 text-slate-600">You will need to log in again on each device.</p>
              <ConfirmSubmitButton title="Sign out of all devices?" message="You will be signed out here and on every other device, and will need to log in again." confirmLabel="Sign out everywhere" variant="primary">
                Sign out of all devices
              </ConfirmSubmitButton>
            </ActionForm>
          </Panel>

          <Panel id="data" icon="download" title="Your data" description="A copy of what we hold about your account.">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-lg text-sm leading-6 text-slate-600">
                Download your account details, profile and membership records as a file. See our{" "}
                <Link href="/privacy" className="font-semibold text-brand hover:underline">Privacy Policy</Link> and{" "}
                <Link href="/terms" className="font-semibold text-brand hover:underline">Terms of Service</Link>.
              </p>
              <a href="/account/export" download className={buttonClass.secondary}><Icon name="download" />Download my data</a>
            </div>
          </Panel>

          {user.userType !== "ADMIN" ? (
            <section id="delete" className="scroll-mt-24 overflow-hidden rounded-2xl border border-rose-200 bg-surface shadow-card">
              <div className="flex items-center gap-3 border-b border-rose-200 bg-rose-50 px-5 py-4 sm:px-6">
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-rose-600"><Icon name="trash" className="h-[18px] w-[18px]" /></span>
                <div>
                  <h2 className="text-base font-semibold text-rose-900">Delete account</h2>
                  <p className="mt-0.5 text-[13px] leading-5 text-rose-900/80">This permanently deletes your account and the profile that belongs to it. It cannot be undone.</p>
                </div>
              </div>
              <ActionForm action={removeAccount} className="space-y-5 p-5 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Current password">
                    <PasswordInput name="password" autoComplete="current-password" />
                  </Field>
                  <Field label="Type DELETE to confirm">
                    <input name="confirmation" required autoComplete="off" placeholder="DELETE" className={inputClass} />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <ConfirmSubmitButton title="Delete your account permanently?" message="All of your data will be removed and you will be signed out. This cannot be undone." confirmLabel="Delete my account">
                    Delete my account
                  </ConfirmSubmitButton>
                </div>
              </ActionForm>
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
