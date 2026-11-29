import { fail } from "./errors";

// Line breaks, tabs and other control characters, including the Unicode line and paragraph separators.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const LINK_LIKE = /:\/\/|www\.|[@/\\]/i;

/**
 * Rejects line breaks and control characters in a single-line field. These values
 * are placed into email subjects and bodies (names, company names, job titles), so
 * a line break would let a member inject their own paragraphs into our emails.
 */
export function assertSingleLine(value: string, label: string) {
  if (CONTROL_CHARACTERS.test(value)) fail(`${label} cannot contain line breaks or special control characters.`);
}

/**
 * For personal names. The name opens the emails we send ("Hi <name>"), including the
 * confirmation email that goes to an address nobody has proven they own yet, so it
 * must not be usable to carry a link.
 */
export function assertPlainName(value: string, label: string) {
  assertSingleLine(value, label);
  if (LINK_LIKE.test(value)) fail(`${label} cannot contain links, email addresses or slashes.`);
}
