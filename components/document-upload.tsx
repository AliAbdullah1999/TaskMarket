"use client";

import { startTransition, useActionState, useState } from "react";
import { uploadDocument } from "@/app/actions/documents";
import { FormMessage } from "@/components/action-form";
import { inputClass } from "@/components/ui";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Upload form for an extra candidate document. Size and type are checked here first so
 * an oversized file gets a clear message instead of a rejected request; the server
 * checks both again, by content.
 */
export function DocumentUpload() {
  const [state, upload, uploading] = useActionState(uploadDocument, undefined);
  const [localError, setLocalError] = useState("");

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        const file = formData.get("document");
        if (!(file instanceof File) || !file.size) return setLocalError("Choose a PDF file to upload.");
        if (file.size > MAX_BYTES) return setLocalError("Each document must be 2 MB or smaller.");
        if (!file.name.toLowerCase().endsWith(".pdf")) return setLocalError("Documents must be PDF files.");
        setLocalError("");
        startTransition(() => upload(formData));
        form.reset();
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-800">Document name</span>
        <input name="label" required minLength={2} maxLength={60} placeholder="e.g. Degree certificate" className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="document-file">Document file (PDF)</label>
        <input
          id="document-file"
          name="document"
          type="file"
          accept="application/pdf,.pdf"
          className="min-w-0 flex-1 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-4 file:py-2 file:text-sm file:font-semibold file:text-brand-ink hover:file:bg-brand-soft-strong"
        />
        <button
          type="submit"
          disabled={uploading}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60"
        >
          {uploading ? "Uploading…" : "Add document"}
        </button>
      </div>
      <p className="text-xs text-slate-500">PDF only, up to 2 MB each.</p>
      <FormMessage state={localError ? { error: localError } : state} />
    </form>
  );
}
