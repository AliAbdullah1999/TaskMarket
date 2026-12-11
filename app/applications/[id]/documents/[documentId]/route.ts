import { getCurrentUser } from "@/lib/auth";
import { cvDownloadResponse } from "@/lib/services/cv";
import { getApplicantDocumentFile } from "@/lib/services/documents";

/**
 * Lets an employer download a document a candidate attached to an application to one of
 * their jobs. Every other case answers 404, so the route never confirms what exists.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await context.params;
  const file = await getApplicantDocumentFile(await getCurrentUser(), id, documentId);
  if (!file) return new Response("Not found.", { status: 404 });
  return cvDownloadResponse(file);
}
