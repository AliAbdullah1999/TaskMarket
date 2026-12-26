import { getCurrentUser } from "@/lib/auth";
import { getOwnDocumentFile } from "@/lib/services/documents";
import { privateFileResponse } from "@/lib/services/files";

/** One of the signed-in worker's own portfolio files. */
export async function GET(_request: Request, context: RouteContext<"/portfolio/file/[id]">) {
  const { id } = await context.params;
  const file = await getOwnDocumentFile(await getCurrentUser(), id);
  if (!file) return new Response("Not found.", { status: 404 });
  return privateFileResponse(file, { inline: true });
}
