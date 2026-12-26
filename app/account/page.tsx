import type { Metadata } from "next";
import Link from "next/link";
import { removeAccount, signOutAllDevices, updateAccount, updatePassword } from "@/app/actions/account";
import { ActionForm, ConfirmSubmitButton, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { TwoStepSettings } from "@/components/two-step-settings";
import { Card, Field, PageHeader, buttonClass, inputClass } from "@/components/ui";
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

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
      <PageHeader eyebrow="Account" title="Account settings" description="Your sign-in and contact details. Your email and phone number are never shown in public listings or candidate search." />
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-semibold text-slate-950">Personal details</h2>
          <ActionForm action={updateAccount} className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name">
                <input name="fullName" required minLength={2} maxLength={100} autoComplete="name" defaultValue={user.fullName} className={inputClass} />
              </Field>
              <Field label="Email" hint={`${user.emailVerifiedAt ? "Confirmed." : "Not confirmed yet."} Contact support to change the email you sign in with.`}>
                <input value={user.email} readOnly disabled className={`${inputClass} bg-slate-50 text-slate-500`} />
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
            <div className="flex justify-end"><SubmitButton pendingLabel="Saving…">Save details</SubmitButton></div>
          </ActionForm>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-slate-950">Change password</h2>
          <ActionForm action={updatePassword} className="mt-5 space-y-5" resetOnSuccess>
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
            <div className="flex justify-end"><SubmitButton pendingLabel="Updating…">Update password</SubmitButton></div>
          </ActionForm>
        </Card>

        <TwoStepSettings state={twoStep} required={user.userType === "ADMIN" && adminTwoFactorRequired()} notice={twoStepNotice} />

        <Card>
          <h2 className="text-lg font-semibold text-slate-950">Security</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Signed in on a shared or lost device? Sign out everywhere to end every session, including this one. Changing your password also signs out all other devices.</p>
          <ActionForm action={signOutAllDevices} className="mt-4">
            <ConfirmSubmitButton title="Sign out of all devices?" message="You will be signed out here and on every other device, and will need to log in again." confirmLabel="Sign out everywhere" variant="primary">
              Sign out of all devices
            </ConfirmSubmitButton>
          </ActionForm>
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-slate-950">Your data</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Download a copy of everything we hold about you: account details, profile, applications, invitations, job listings and membership records. See our{" "}
            <Link href="/privacy" className="font-semibold text-brand hover:underline">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="font-semibold text-brand hover:underline">Terms of Service</Link>.
          </p>
          <a href="/account/export" download className={`${buttonClass.secondary} mt-4`}>Download my data</a>
        </Card>

        {user.userType !== "ADMIN" ? (
          <Card className="border-rose-200">
            <h2 className="text-lg font-semibold text-rose-900">Delete account</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This permanently deletes your account{user.userType === "EMPLOYER" ? ", company profile, job listings and the applications received for them" : ", career profile and applications"}. It cannot be undone.
            </p>
            <ActionForm action={removeAccount} className="mt-5 space-y-5">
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
          </Card>
        ) : null}
      </div>
    </main>
  );
}
