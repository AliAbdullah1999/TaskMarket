import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { confirmPaymentForMember } from "@/lib/services/payments";

/**
 * Where the payment provider sends the member after checkout. Nothing in this request is
 * trusted: the server asks the provider whether the member's own payment was received,
 * and only then is the membership active. Opening this address by hand achieves nothing.
 */
export async function GET(request: Request) {
  const paymentId = new URL(request.url).searchParams.get("payment") ?? "";
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/pricing");
  const outcome = await confirmPaymentForMember(user, paymentId);
  redirect(`/pricing?payment=${outcome === "paid" ? "success" : outcome === "pending" ? "pending" : "unknown"}`);
}
