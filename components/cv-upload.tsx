"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { removeCv, uploadCv } from "@/app/actions/cv";
import { FormMessage } from "@/components/action-form";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * CV card on the candidate profile. The size and type are checked here first, so a file
 * that is too large gets a clear message instead of a rejected request; the server
 * checks both again.
 */
export function CvUpload({ cv }: { cv: { fileName: string; size: string; uploaded: string } | null }) {
  const [uploadState, upload, uploading] = useActionState(uploadCv, undefined);
  const [removeState, remove, removing] = useActionState(removeCv, undefined);
  const [localError, setLocalError] = useState("");
  const [last, setLast] = useState<"upload" | "remove">("upload");
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = uploading || removing;

  return (
    <div>
      {cv ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-muted p-4" data-cv-file={cv.fileName}>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{cv.fileName}</p>
            <p className="mt-0.5 text-xs text-slate-500">{cv.size} · uploaded {cv.uploaded}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/profile/cv" className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-surface px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Download</a>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!window.confirm("Remove your CV? Employers you applied to will no longer be able to download it.")) return;
                setLocalError("");
                setLast("remove");
                startTransition(() => remove());
              }}
              className="inline-flex min-h-10 items-center rounded-lg border border-rose-200 bg-surface px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
            >
              {removing ? "Removing…" : "Remove"}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm leading-6 text-slate-600">You have not added a CV yet.</p>
      )}
      <form
        className="mt-4 flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const file = inputRef.current?.files?.[0];
          if (!file) return setLocalError("Choose a PDF file to upload.");
          if (file.size > MAX_BYTES) return setLocalError("Your CV must be 2 MB or smaller.");
          if (!/\.pdf$/i.test(file.name)) return setLocalError("Your CV must be a PDF file.");
          setLocalError("");
          setLast("upload");
          const formData = new FormData(event.currentTarget);
          startTransition(() => upload(formData));
          event.currentTarget.reset();
        }}
      >
        <label className="sr-only" htmlFor="cv-file">CV file (PDF)</label>
        <input
          ref={inputRef}
          id="cv-file"
          name="cv"
          type="file"
          accept="application/pdf,.pdf"
          className="min-w-0 flex-1 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-4 file:py-2 file:text-sm file:font-semibold file:text-brand-ink hover:file:bg-brand-soft-strong"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60"
        >
          {uploading ? "Uploading…" : cv ? "Replace CV" : "Upload CV"}
        </button>
      </form>
      <p className="mt-2 text-xs text-slate-500">PDF only, up to 2 MB.</p>
      {localError ? <FormMessage state={{ error: localError }} /> : <FormMessage state={last === "upload" ? uploadState : removeState} />}
    </div>
  );
}
