/**
 * Removes contact details from free text a worker wrote about themselves. Employers pay
 * to see how to reach a worker, so a phone number or email typed into a headline or
 * summary must not be shown with the rest of the profile.
 */
const EMAIL = /[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[\w-]+)+/gi;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b(?:wa\.me|t\.me|fb\.com|facebook\.com|instagram\.com|linkedin\.com)\/\S*/gi;
// Seven or more digits, allowing spaces, dashes, dots and brackets between them.
const PHONE = /(?:\+|00)?\d(?:[\s().-]*\d){6,}/g;

export const REDACTED = "[contact hidden]";

export function redactContact(text: string | null | undefined) {
  if (!text) return text ?? null;
  return text.replace(EMAIL, REDACTED).replace(LINK, REDACTED).replace(PHONE, REDACTED);
}

export function containsContact(text: string | null | undefined) {
  return Boolean(text) && redactContact(text) !== text;
}
