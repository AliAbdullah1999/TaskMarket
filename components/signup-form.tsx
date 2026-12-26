"use client";

import Link from "next/link";
import { signup } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { Field, Icon, WithIcon, inputClass } from "@/components/ui";
import { CITIES } from "@/lib/constants";

type SignupRole = "CANDIDATE" | "EMPLOYER";

/** One account type per page: the worker and employer forms live at /signup/worker and /signup/employer. */
export function SignupForm({ role }: { role: SignupRole }) {
  const isEmployer = role === "EMPLOYER";

  return (
    <ActionForm action={signup} className="mt-7 space-y-6">
      <input type="hidden" name="userType" value={role} />

      {!isEmployer ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-800">What kind of work are you looking for?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { value: "DAILY_WAGE", title: "Daily-wage or task work", body: "Paid by the day or by the job" },
              { value: "SALARIED", title: "Salaried job", body: "Regular work with a monthly salary" },
            ].map((item, index) => (
              <label key={item.value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface-muted p-4 hover:border-slate-300 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                <input type="radio" name="workType" value={item.value} required defaultChecked={index === 0} className="mt-1 h-4 w-4 accent-brand" />
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{item.title}</span>
                  <span className="block text-xs text-slate-600">{item.body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <WithIcon icon="user"><input name="fullName" required minLength={2} maxLength={100} autoComplete="name" placeholder="Enter your full name" className={`${inputClass} pl-11`} /></WithIcon>
        </Field>
        {isEmployer ? (
          <Field label="Company name" hint="Required for employer accounts">
            <WithIcon icon="building"><input name="businessName" required minLength={2} maxLength={120} autoComplete="organization" placeholder="Your company" className={`${inputClass} pl-11`} /></WithIcon>
          </Field>
        ) : null}
        <Field label="Email">
          <WithIcon icon="mail"><input name="email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" className={`${inputClass} pl-11`} /></WithIcon>
        </Field>
        <Field label={isEmployer ? "Mobile number (optional)" : "Mobile number"} hint={isEmployer ? "Like 03001234567." : "Like 03001234567. Shown only to an employer who pays to unlock your contact details."}>
          <WithIcon icon="phone"><input name="phone" type="tel" inputMode="tel" required={!isEmployer} placeholder="03001234567" autoComplete="tel" pattern="(\+92|0)3[0-9\s\-]{9,12}" title="A Pakistani mobile number, like 03001234567 or +923001234567" className={`${inputClass} pl-11`} /></WithIcon>
        </Field>
        <Field label="City">
          <WithIcon icon="pin"><select name="city" required defaultValue="" className={`${inputClass} pl-11`}>
            <option value="" disabled>
              Select city
            </option>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select></WithIcon>
        </Field>
        <Field label="Password">
          <PasswordInput name="password" autoComplete="new-password" meter emailField="email" placeholder="Create a password" />
        </Field>
      </div>

      <label className="flex items-start gap-3 text-sm leading-6 text-slate-700">
        <input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4 accent-brand" />
        <span>
          I am 18 or older and I agree to the{" "}
          <Link href="/terms" target="_blank" className="font-semibold text-brand hover:underline">Terms of Service</Link> and{" "}
          <Link href="/privacy" target="_blank" className="font-semibold text-brand hover:underline">Privacy Policy</Link>.
        </span>
      </label>

      <SubmitButton className="!min-h-12 w-full text-[15px]" pendingLabel="Creating account…">
        Create account
        <Icon name="arrow-right" className="h-5 w-5" />
      </SubmitButton>
    </ActionForm>
  );
}
