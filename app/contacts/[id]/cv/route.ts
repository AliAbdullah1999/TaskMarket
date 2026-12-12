import { getCurrentUser } from "@/lib/auth";
import { cvDownloadResponse } from "@/lib/services/cv";
import { getUnlockedCvFile } from "@/lib/services/unlocks";

/** The CV of a worker the signed-in employer has paid to unlock. Anything else is "not found". */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const file = await getUnlockedCvFile(await getCurrentUser(), id);
  if (!file) return new Response("Not found", { status: 404 });
  return cvDownloadResponse(file);
}
