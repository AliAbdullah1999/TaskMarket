import { cleanCvFileName, looksLikePdf } from "./cv";

/**
 * Shared checks for uploaded files other than the CV: verification documents and
 * portfolio items. The type is decided from the first bytes of the file, never from its
 * name or from what the browser reported.
 */
export type FileKind = "pdf" | "jpeg" | "png" | "webp";

export const MIME_TYPES: Record<FileKind, string> = { pdf: "application/pdf", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const EXTENSIONS: Record<FileKind, string> = { pdf: "pdf", jpeg: "jpg", png: "png", webp: "webp" };

export function detectFileKind(bytes: Uint8Array): FileKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString("latin1") === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString("latin1") === "WEBP") return "webp";
  if (looksLikePdf(bytes)) return "pdf";
  return null;
}

export function isImageKind(kind: FileKind) {
  return kind !== "pdf";
}

/** A safe stored name with the extension that matches the real content. */
export function cleanFileName(raw: string, kind: FileKind) {
  const stem = cleanCvFileName(raw.replace(/\.(pdf|jpe?g|png|webp)$/i, "")).replace(/\.pdf$/, "");
  return `${stem === "CV" ? "file" : stem}.${EXTENSIONS[kind]}`;
}

/**
 * Response for a private file. PDFs are always downloads. Images may be shown inside the
 * page that asked for them (`inline`), and only with one of the image types above.
 */
export function privateFileResponse(file: { fileName: string; mimeType: string; data: Uint8Array }, options: { inline?: boolean } = {}) {
  const known = (Object.values(MIME_TYPES) as string[]).includes(file.mimeType);
  const mimeType = known ? file.mimeType : "application/octet-stream";
  const inline = Boolean(options.inline) && mimeType.startsWith("image/");
  const ascii = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(Buffer.from(file.data), {
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(file.data.byteLength),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // A file opened directly must not be able to run anything or load anything.
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
