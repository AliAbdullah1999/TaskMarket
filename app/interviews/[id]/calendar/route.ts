import { getCurrentUser } from "@/lib/auth";
import { buildCalendarFile } from "@/lib/calendar";
import { getInterviewForCalendar } from "@/lib/services/interviews";

/**
 * Calendar file (.ics) for a confirmed interview, for its two participants only.
 * Every other case answers 404, so the route never confirms what exists.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const event = await getInterviewForCalendar(await getCurrentUser(), id);
  if (!event) return new Response("Not found.", { status: 404 });
  return new Response(buildCalendarFile(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="interview.ics"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
