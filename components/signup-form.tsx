"use client";

import Link from "next/link";
import { useState } from "react";
import { signup } from "@/app/actions/auth";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { Field, Icon, WithIcon, inputClass } from "@/components/ui";
import { CITIES } from "@/lib/constants";

type SignupRole = "CANDIDATE" | "EMPLOYER";

const roles: { value: SignupRole; icon: "user" | "briefcase"; title: string; body: string }[] = [
  { value: "CANDIDATE", icon: "user", title: "As a worker", body: "Build a profile, discover jobs and apply." },
  { value: "EMPLOYER", icon: "briefcase", title: "As an employer", body: "Post vacancies and manage applicants." },
];

export function SignupForm({ appName, defaultRole }: { appName: string; defaultRole: SignupRole }) {
  const [role, setRole] = useState<SignupRole>(defaultRole);
  const isEmployer = role === "EMPLOYER";

  return (
    <ActionForm action={signup} className="mt-7 space-y-6">
      <fieldset>
        <legend className="sr-only">How will you use {appName}?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {roles.map((item) => (
            <label
              key={item.value}
              className="group flex cursor-pointer items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 transition hover:border-slate-300 has-[:checked]:border-transparent has-[:checked]:bg-linear-to-b has-[:checked]:from-brand has-[:checked]:to-brand-strong has-[:checked]:text-white has-[:checked]:shadow-md has-[:checked]:shadow-brand/30 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name="userType"
                value={item.value}
                checked={role === item.value}
                onChange={() => setRole(item.value)}
                className="sr-only"
              />
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-slate-800 group-has-[:checked]:bg-white/20 group-has-[:checked]:text-white"><Icon name={item.icon} className="h-6 w-6" /></span>
              <span>
                <span className="block font-semibold">{item.title}</span>
                <span className="mt-0.5 block text-xs text-slate-600 group-has-[:checked]:text-white/90">{item.body}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {!isEmployer ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-800">What kind of work are you looking for?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { value: "DAILY_WAGE", title: "Daily-wage or task work", body: "Paid by the day or by the job" },
              { value: "SALARIED", title: "Salaried job", body: "Regular work with a monthly salary" },
            ].map((item, index) => (
              <label key={item.value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-300 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                <input type="radio" name="workType" value={item.value} required defaultChecked={index === 0} className="mt-1 h-4 w-4 accent-emerald-700" />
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
        <input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4 accent-emerald-700" />
        <span>
          I am 18 or older and I agree to the{" "}
          <Link href="/terms" target="_blank" className="font-semibold text-brand hover:underline">Terms of Service</Link> and{" "}
          <Link href="/privacy" target="_blank" className="font-semibold text-brand hover:underline">Privacy Policy</Link>.
        </span>
      </label>

      <SubmitButton className="min-h-13 w-full text-base" pendingLabel="Creating account…">
        Create account
        <Icon name="arrow-right" className="h-5 w-5" />
      </SubmitButton>
    </ActionForm>
  );
}
