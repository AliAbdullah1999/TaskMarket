"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef } from "react";
import type { ActionState } from "@/lib/action-state";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

const PendingContext = createContext(false);

/**
 * Form bound to a server action that shows its error/success message.
 * Submits via a transition instead of `<form action>` so React does not wipe
 * the user's input when the server rejects it.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  id,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Lets fields elsewhere on the page join this form with the `form` attribute. */
  id?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resetOnSuccess && state && !state.error) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      id={id}
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        // Pass the submitter so named buttons (e.g. outcome=release) are included.
        const formData = new FormData(event.currentTarget, event.nativeEvent.submitter);
        startTransition(() => formAction(formData));
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
      <FormMessage state={state} />
    </form>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state?.error && !state?.success) return null;
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={`mt-3 rounded-lg border px-3.5 py-2.5 text-sm font-medium leading-6 ${
        state.error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"
      }`}
    >
      {state.error ?? state.success}
    </p>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  className = "",
  pendingLabel,
}: {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "danger" | "dark";
  className?: string;
  pendingLabel?: string;
}) {
  const pending = useContext(PendingContext);
  const styles = {
    primary: "bg-brand text-white hover:bg-brand-strong",
    secondary: "border border-brand/45 bg-surface text-brand hover:border-brand hover:bg-brand-soft",
    danger: "border border-rose-200 bg-surface text-rose-700 hover:bg-rose-50",
    dark: "bg-brand text-white hover:bg-brand-strong",
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${styles} ${className}`}
    >
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

export function ConfirmSubmitButton({
  children,
  title,
  message,
  confirmLabel,
  variant = "danger",
}: {
  children: React.ReactNode;
  title: string;
  message: string;
  confirmLabel: string;
  variant?: "danger" | "primary";
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const pending = useContext(PendingContext);
  const confirmStyles = variant === "danger"
    ? "bg-rose-600 text-white hover:bg-rose-700"
    : "bg-brand text-white hover:bg-brand-strong";

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => dialogRef.current?.showModal()}
        className={`inline-flex min-h-11 items-center justify-center rounded-lg border px-5 py-2.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
          variant === "danger"
            ? "border-rose-200 bg-surface text-rose-700 hover:bg-rose-50"
            : "border-line bg-surface text-slate-700 hover:bg-surface-muted"
        }`}
      >
        {children}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        className="m-auto w-[min(92vw,28rem)] rounded-[16px] border border-line bg-surface p-0 text-slate-900 shadow-raised backdrop:bg-slate-950/40"
      >
        <div className="p-6">
          <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
          <p id={`${id}-message`} className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex min-h-10 items-center rounded-lg border border-line px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              onClick={() => dialogRef.current?.close()}
              className={`inline-flex min-h-10 items-center rounded-lg px-4 py-2 text-sm font-semibold disabled:cursor-wait disabled:opacity-60 ${confirmStyles}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
