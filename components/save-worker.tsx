"use client";

import { startTransition, useActionState } from "react";
import { saveWorkerAction, unsaveWorkerAction } from "@/app/actions/saved";

/** Save or remove one worker from the employer's saved list. The server decides; this only shows the result. */
export function SaveWorkerButton({ profileId, saved }: { profileId: string; saved: boolean }) {
  const [saveState, save, saving] = useActionState(saveWorkerAction, undefined);
  const [removeState, remove, removing] = useActionState(unsaveWorkerAction, undefined);
  const busy = saving || removing;
  const error = saveState?.error ?? removeState?.error;
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        aria-pressed={saved}
        disabled={busy}
        onClick={() => {
          const formData = new FormData();
          formData.set("profileId", profileId);
          startTransition(() => (saved ? remove(formData) : save(formData)));
        }}
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${saved ? "border-brand bg-brand-soft text-brand-ink" : "border-slate-300 bg-surface text-slate-700 hover:border-brand hover:text-brand"}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="h-4 w-4"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" /></svg>
        {busy ? "Working…" : saved ? "Saved" : "Save"}
      </button>
      {error ? <span role="alert" className="mt-1 text-xs text-rose-700">{error}</span> : null}
    </span>
  );
}
