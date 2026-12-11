import { getCurrentUser } from "@/lib/auth";
import { cvDownloadResponse } from "@/lib/services/cv";
import { getOwnDocumentFile } from "@/lib/services/documents";

/** Lets a signed-in candidate download one of their own documents. */
export async function GET(_request: Request, context: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await context.params;
  const file = await getOwnDocumentFile(await getCurrentUser(), documentId);
  if (!file) return new Response("Not found.", { status: 404 });
  return cvDownloadResponse(file);
}
