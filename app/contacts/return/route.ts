import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { confirmReturnedPayment } from "@/lib/services/payments";

/**
 * Where the payment provider sends an employer after paying a service fee. Nothing in
 * this request is trusted: the server asks the provider whether the employer's own
 * payment was received, and only then are the contact details unlocked.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/contacts");
  const outcome = await confirmReturnedPayment(user, {
    ids: [params.get("payment"), params.get("order_id")],
    references: [params.get("tracker"), params.get("reference")],
  });
  redirect(`/contacts?payment=${outcome === "paid" ? "success" : outcome === "pending" ? "pending" : "unknown"}`);
}
