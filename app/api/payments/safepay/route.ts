import { verifySafepayWebhook } from "@/lib/safepay";
import { confirmPaymentByReference } from "@/lib/services/payments";

/**
 * Safepay webhook (events payment.succeeded / payment.failed). It catches a member who
 * paid and then closed the browser before returning to the site. The signature is
 * checked on the raw body, and even a valid event is only a prompt: the payment's state
 * is then fetched from Safepay before any membership is activated.
 */
export async function POST(request: Request) {
  if (!process.env.SAFEPAY_WEBHOOK_SECRET?.trim()) return Response.json({ error: "Not found" }, { status: 404 });
  const raw = await request.text();
  if (raw.length > 100_000 || !verifySafepayWebhook(raw, request.headers.get("x-sfpy-signature"))) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  let reference = "";
  try {
    const event = JSON.parse(raw) as { data?: { tracker?: unknown } };
    if (typeof event.data?.tracker === "string") reference = event.data.tracker;
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }
  const outcome = await confirmPaymentByReference(reference);
  return Response.json({ received: true, outcome });
}
