import { getCurrentUser } from "@/lib/auth";
import { privateFileResponse } from "@/lib/services/files";
import { getVerificationFileForAdmin } from "@/lib/services/verification";
import { adminNeedsTwoFactorSetup } from "@/lib/two-factor-policy";

/** A verification upload for the administrator reviewing it. Each view is written to the audit log. */
export async function GET(_request: Request, context: RouteContext<"/admin/verifications/file/[id]">) {
  const { id } = await context.params;
  const user = await getCurrentUser();
  if (!user || user.userType !== "ADMIN" || adminNeedsTwoFactorSetup(user)) return new Response("Not found.", { status: 404 });
  const file = await getVerificationFileForAdmin(user, id);
  if (!file) return new Response("Not found.", { status: 404 });
  return privateFileResponse(file, { inline: true });
}
