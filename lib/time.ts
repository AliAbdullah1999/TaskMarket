/** Pakistan Standard Time is UTC+5 all year (no daylight saving). */
export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The instant the current Pakistan-time calendar month began. */
export function pktMonthStart(date: Date = new Date()) {
  const pkt = new Date(date.getTime() + PKT_OFFSET_MS);
  return new Date(Date.UTC(pkt.getUTCFullYear(), pkt.getUTCMonth(), 1) - PKT_OFFSET_MS);
}

/** The instant the next Pakistan-time calendar month begins. */
export function pktNextMonthStart(date: Date = new Date()) {
  const pkt = new Date(date.getTime() + PKT_OFFSET_MS);
  return new Date(Date.UTC(pkt.getUTCFullYear(), pkt.getUTCMonth() + 1, 1) - PKT_OFFSET_MS);
}

/**
 * Reads the value of a `datetime-local` field ("2026-12-24T15:30") as Pakistan time.
 * Returns null when it is not a real date and time.
 */
export function parsePktDateTime(value: string): Date | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const utc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(utc);
  // Date.UTC rolls impossible dates over (31 February becomes March), so compare the parts.
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute) return null;
  return new Date(utc - PKT_OFFSET_MS);
}

/** The Pakistan-time value a `datetime-local` field expects for this instant. */
export function toPktDateTimeInput(date: Date) {
  return new Date(date.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 16);
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS);
}
