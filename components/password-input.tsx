"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon, inputClass } from "@/components/ui";
import { PASSWORD_MAX, PASSWORD_MIN, checkPassword } from "@/lib/password-rules";

const levels = [
  { label: "Too weak", bar: "bg-rose-500", text: "text-rose-700" },
  { label: "Fair", bar: "bg-amber-500", text: "text-amber-700" },
  { label: "Good", bar: "bg-lime-600", text: "text-lime-700" },
  { label: "Strong", bar: "bg-emerald-600", text: "text-emerald-700" },
  { label: "Very strong", bar: "bg-emerald-700", text: "text-emerald-800" },
];

function Rule({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-1.5 ${met ? "text-emerald-700" : "text-slate-500"}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0">
        {met ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <circle cx="12" cy="12" r="7" />}
      </svg>
      <span>{children}<span className="sr-only">{met ? " (met)" : " (not met yet)"}</span></span>
    </li>
  );
}

/**
 * A password box with a show/hide button and a Caps Lock warning.
 * - `meter` adds the strength meter and the rules the server enforces, for new passwords.
 * - `emailField` names the form's email input, so the meter can warn when the password contains it.
 * - `confirmOf` names the password this one must repeat, and says whether they match.
 * Place it inside a Field, which supplies the label.
 */
export function PasswordInput({
  name,
  autoComplete,
  meter = false,
  emailField,
  confirmOf,
  required = true,
  placeholder,
}: {
  name: string;
  autoComplete: "current-password" | "new-password";
  meter?: boolean;
  emailField?: string;
  confirmOf?: string;
  required?: boolean;
  placeholder?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [value, setValue] = useState("");
  const [email, setEmail] = useState("");
  const [original, setOriginal] = useState("");

  // Follow the fields this one depends on (the email, or the password being repeated).
  useEffect(() => {
    const form = input.current?.form;
    if (!form || (!emailField && !confirmOf)) return;
    const read = (field: string | undefined) => {
      const element = field ? form.elements.namedItem(field) : null;
      return element instanceof HTMLInputElement ? element.value : "";
    };
    const sync = () => {
      setEmail(read(emailField));
      setOriginal(read(confirmOf));
    };
    sync();
    form.addEventListener("input", sync);
    return () => form.removeEventListener("input", sync);
  }, [emailField, confirmOf]);

  // The box is controlled, so clearing the form (after a successful save) must clear it too.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const clear = () => setValue("");
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);

  const check = checkPassword(value, email);
  const level = levels[check.score]!;
  const isNew = autoComplete === "new-password";
  const mismatch = Boolean(confirmOf) && value.length > 0 && value !== original;
  const matches = Boolean(confirmOf) && value.length > 0 && value === original;

  return (
    <span className="block">
      <span className="relative block">
        <Icon name="lock" className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
        <input
          ref={input}
          name={name}
          type={visible ? "text" : "password"}
          required={required}
          minLength={isNew ? PASSWORD_MIN : undefined}
          maxLength={PASSWORD_MAX}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={meter || confirmOf ? helpId : undefined}
          aria-invalid={mismatch || undefined}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
          placeholder={placeholder}
          className={`${inputClass} pl-11 pr-12`}
        />
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          title={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-slate-500 hover:text-brand"
        >
          <Icon name={visible ? "eye-off" : "eye"} className="h-[18px] w-[18px]" />
        </button>
      </span>

      {capsLock ? <span role="status" className="mt-1.5 block text-xs font-medium text-amber-700">Caps Lock is on.</span> : null}

      {meter ? (
        <span id={helpId} className="mt-2 block">
          <span aria-hidden="true" className="flex gap-1">
            {[1, 2, 3, 4].map((step) => (
              <span key={step} className={`h-1.5 flex-1 rounded-full ${value && (check.score >= step || (check.score === 0 && step === 1)) ? level.bar : "bg-slate-200"}`} />
            ))}
          </span>
          <span role="status" className={`mt-1.5 block text-xs font-medium ${value ? level.text : "text-slate-500"}`}>
            {!value
              ? "Password strength"
              : check.common
                ? "Too common: this is one of the first passwords attackers try."
                : check.containsEmail
                  ? "Too weak: it should not contain your email address."
                  : `Strength: ${level.label}${check.score === 1 ? ". Make it longer, or mix in capitals and symbols." : ""}`}
          </span>
          <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <Rule met={check.longEnough}>{PASSWORD_MIN}+ characters</Rule>
            <Rule met={check.hasLetter}>A letter</Rule>
            <Rule met={check.hasNumber}>A number</Rule>
          </ul>
        </span>
      ) : null}

      {confirmOf && (mismatch || matches) ? (
        <span id={helpId} role="status" className={`mt-1.5 block text-xs font-medium ${matches ? "text-emerald-700" : "text-rose-700"}`}>
          {matches ? "Passwords match." : "The passwords do not match yet."}
        </span>
      ) : null}
    </span>
  );
}
