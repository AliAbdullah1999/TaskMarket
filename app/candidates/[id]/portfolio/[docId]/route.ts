import { getCurrentUser } from "@/lib/auth";
import { getPortfolioFileForEmployer } from "@/lib/services/documents";
import { privateFileResponse } from "@/lib/services/files";

/**
 * One portfolio item of a worker, for an employer the worker allowed to see it: public
 * photographs for an employer who can see the profile, "unlocked" items only after the
 * unlock. Anything else answers "not found", so the address never confirms a file exists.
 */
export async function GET(_request: Request, context: RouteContext<"/candidates/[id]/portfolio/[docId]">) {
  const { id, docId } = await context.params;
  const file = await getPortfolioFileForEmployer(await getCurrentUser(), id, docId);
  if (!file) return new Response("Not found.", { status: 404 });
  return privateFileResponse(file, { inline: true });
}
