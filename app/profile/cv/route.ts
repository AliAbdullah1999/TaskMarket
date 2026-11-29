import { getCurrentUser } from "@/lib/auth";
import { cvDownloadResponse, getOwnCvFile } from "@/lib/services/cv";

/** Lets a signed-in candidate download their own CV. */
export async function GET() {
  const file = await getOwnCvFile(await getCurrentUser());
  if (!file) return new Response("Not found.", { status: 404 });
  return cvDownloadResponse(file);
}
