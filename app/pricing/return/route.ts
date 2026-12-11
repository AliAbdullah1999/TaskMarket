import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { confirmReturnedPayment } from "@/lib/services/payments";

/**
 * Where the payment provider sends the member after checkout. Nothing in this request is
 * trusted: its parameters only help find which of the member's own payments to check.
 * The server then asks the provider whether that payment was received, and only then is
 * the membership active. Opening this address by hand achieves nothing.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/pricing");
  const outcome = await confirmReturnedPayment(user, {
    ids: [params.get("payment"), params.get("order_id")],
    references: [params.get("tracker"), params.get("reference")],
  });
  redirect(`/pricing?payment=${outcome === "paid" ? "success" : outcome === "pending" ? "pending" : "unknown"}`);
}
