/**
 * Calendar entries for confirmed interviews: an .ics file and a Google Calendar link.
 * Pure functions with no database access, so emails and pages can both use them.
 */
import { APP_NAME } from "@/lib/constants";

export const interviewModeLabels: Record<string, string> = { VIDEO: "Video call", PHONE: "Phone call", IN_PERSON: "In person" };

export type CalendarEvent = { id: string; title: string; description: string; location: string; start: Date; end: Date };

/** 20261224T103000Z */
function calendarStamp(date: Date) {
  return `${date.toISOString().slice(0, 19).split("-").join("").split(":").join("")}Z`;
}

const BACKSLASH = String.fromCharCode(92);
const LINE_BREAK = String.fromCharCode(13, 10);

/** Escapes text for an iCalendar field (RFC 5545): backslash, semicolon, comma and line breaks. */
function calendarText(value: string) {
  return value
    .split(BACKSLASH).join(BACKSLASH + BACKSLASH)
    .split(";").join(`${BACKSLASH};`)
    .split(",").join(`${BACKSLASH},`)
    .split(String.fromCharCode(13)).join("")
    .split(String.fromCharCode(10)).join(`${BACKSLASH}n`);
}

/** A one-event .ics file. Times are written in UTC, so every calendar shows the right local time. */
export function buildCalendarFile(event: CalendarEvent, now = new Date()) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${APP_NAME}//Interview//EN`,
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:interview-${event.id}@connect-hr`,
    `DTSTAMP:${calendarStamp(now)}`,
    `DTSTART:${calendarStamp(event.start)}`,
    `DTEND:${calendarStamp(event.end)}`,
    `SUMMARY:${calendarText(event.title)}`,
    `DESCRIPTION:${calendarText(event.description)}`,
    ...(event.location ? [`LOCATION:${calendarText(event.location)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join(LINE_BREAK);
}

/** A link that opens Google Calendar with the event filled in. */
export function googleCalendarUrl(event: Pick<CalendarEvent, "title" | "description" | "location" | "start" | "end">) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${calendarStamp(event.start)}/${calendarStamp(event.end)}`,
    details: event.description,
  });
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
