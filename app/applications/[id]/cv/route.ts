import { getCurrentUser } from "@/lib/auth";
import { cvDownloadResponse, getApplicantCvFile } from "@/lib/services/cv";

/**
 * Lets an employer download the CV a candidate included with an application to one of
 * their jobs. Every other case answers 404, so the route never confirms what exists.
 */
export async function GET(_request: Request, context: RouteContext<"/applications/[id]/cv">) {
  const { id } = await context.params;
  const file = await getApplicantCvFile(await getCurrentUser(), id);
  if (!file) return new Response("Not found.", { status: 404 });
  return cvDownloadResponse(file);
}
