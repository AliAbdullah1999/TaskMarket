import { getCurrentUser } from "@/lib/auth";
import { privateFileResponse } from "@/lib/services/files";
import { getOwnVerificationFile } from "@/lib/services/verification";

/** A member's own verification upload. Anyone else's answers "not found". */
export async function GET(_request: Request, context: RouteContext<"/verification/file/[id]">) {
  const { id } = await context.params;
  const file = await getOwnVerificationFile(await getCurrentUser(), id);
  if (!file) return new Response("Not found.", { status: 404 });
  return privateFileResponse(file);
}
