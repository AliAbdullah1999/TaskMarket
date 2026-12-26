"use client";

import { useState } from "react";

const TARGET_BYTES = 900 * 1024;
const MAX_SIDE = 1800;

async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && (blob.size <= TARGET_BYTES || quality === 0.55)) return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  return file;
}

/**
 * A file field for photographs and PDFs. Photographs are redrawn in the browser before
 * they are sent: that makes a phone camera picture small enough to upload and leaves out
 * the location and device details cameras store inside the file. PDFs are sent as they
 * are. Without scripts it is an ordinary file field, and the server checks every file
 * again either way.
 */
export function ImageFileInput({ name, required, accept = "image/jpeg,image/png,image/webp,application/pdf", id }: { name: string; required?: boolean; accept?: string; id?: string }) {
  const [note, setNote] = useState("");
  return (
    <span className="block">
      <input
        id={id}
        name={name}
        type="file"
        required={required}
        accept={accept}
        className="block w-full cursor-pointer rounded-lg border border-dashed border-line-strong bg-brand-subtle p-2.5 text-sm text-slate-700 hover:border-brand file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-brand-soft-strong file:bg-surface file:px-4 file:text-sm file:font-semibold file:text-brand-deep hover:file:border-brand"
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          setNote("");
          if (!file || !file.type.startsWith("image/")) return;
          try {
            const smaller = await shrink(file);
            const transfer = new DataTransfer();
            transfer.items.add(smaller);
            input.files = transfer.files;
            setNote(`Photo prepared for upload (${Math.max(1, Math.round(smaller.size / 1024))} KB).`);
          } catch {
            // The original file is sent; the server will say if it is too large.
          }
        }}
      />
      {note ? <span className="mt-1 block text-[13px] text-slate-500">{note}</span> : null}
    </span>
  );
}
