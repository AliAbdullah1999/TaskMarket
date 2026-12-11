"use client";

/** Ticks or clears every checkbox that belongs to `formId`, wherever it sits on the page. */
export function SelectAll({ formId, name, label }: { formId: string; name: string; label: string }) {
  return (
    <label className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700">
      <input
        type="checkbox"
        className="accent-emerald-600"
        onChange={(event) => {
          const form = document.getElementById(formId);
          if (!(form instanceof HTMLFormElement)) return;
          for (const element of form.elements) {
            if (element instanceof HTMLInputElement && element.type === "checkbox" && element.name === name) element.checked = event.target.checked;
          }
        }}
      />
      {label}
    </label>
  );
}
