import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Safepay hosted card checkout (https://getsafepay.com), following the calls made by
 * Safepay's own SDK. The member pays on Safepay's page; card details never reach this
 * site. A payment counts as received only when Safepay tells this server so directly
 * (fetchPaymentState), never because of anything the browser sends back.
 *
 * Environment:
 *   SAFEPAY_SECRET_KEY      server secret, sent as X-SFPY-MERCHANT-SECRET
 *   SAFEPAY_API_KEY         public merchant key (sec_...)
 *   SAFEPAY_ENVIRONMENT     "sandbox" (default) or "production"
 *   SAFEPAY_WEBHOOK_SECRET  optional; shared secret of the webhook endpoint
 */
const ENVIRONMENTS = {
  production: { api: "https://api.getsafepay.com", checkout: "https://getsafepay.com" },
  sandbox: { api: "https://sandbox.api.getsafepay.com", checkout: "https://sandbox.api.getsafepay.com" },
} as const;

export type PaymentGateway = {
  /** Opens a payment for `amount` rupees and returns the gateway's reference and the page to send the member to. */
  createCheckout(input: { amount: number; orderId: string; redirectUrl: string; cancelUrl: string }): Promise<{ reference: string; url: string }>;
  /** Asks the gateway, server to server, whether the payment was received. */
  fetchPaymentState(reference: string): Promise<"paid" | "unpaid">;
};

function config() {
  const secretKey = process.env.SAFEPAY_SECRET_KEY?.trim();
  const apiKey = process.env.SAFEPAY_API_KEY?.trim();
  if (!secretKey || !apiKey) return null;
  const environment = process.env.SAFEPAY_ENVIRONMENT?.trim() === "production" ? "production" : "sandbox";
  return { secretKey, apiKey, environment, ...ENVIRONMENTS[environment] } as const;
}

export function safepayConfigured() {
  return config() !== null;
}

/** True when payments are real. The sandbox takes test cards only, so the page says so. */
export function safepayIsLive() {
  return config()?.environment === "production";
}

async function request(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const settings = config();
  if (!settings) throw new Error("Safepay is not configured.");
  const response = await fetch(settings.api + path, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", "X-SFPY-MERCHANT-SECRET": settings.secretKey },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const parsed: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Safepay ${method} ${path.split("/").slice(0, 4).join("/")} responded with status ${response.status}`);
  if (!parsed || typeof parsed !== "object" || !("data" in parsed)) throw new Error("Unexpected response from Safepay.");
  return (parsed as { data: unknown }).data;
}

const TRACKER_PATTERN = /^track_[A-Za-z0-9-]{8,80}$/;

export const safepay: PaymentGateway = {
  async createCheckout({ amount, orderId, redirectUrl, cancelUrl }) {
    const settings = config();
    if (!settings) throw new Error("Safepay is not configured.");
    // Amounts are sent in paisa: PKR 1,499 is 149900.
    const session = (await request("POST", "/order/payments/v3/", {
      merchant_api_key: settings.apiKey,
      intent: "CYBERSOURCE",
      mode: "payment",
      currency: "PKR",
      amount: amount * 100,
      include_fees: false,
      metadata: { order_id: orderId },
    })) as { tracker?: { token?: unknown } } | null;
    const reference = session?.tracker?.token;
    if (typeof reference !== "string" || !TRACKER_PATTERN.test(reference)) throw new Error("Safepay did not return a payment reference.");
    const token = await request("POST", "/client/passport/v1/token");
    if (typeof token !== "string" || !token) throw new Error("Safepay did not return a checkout token.");
    const query = new URLSearchParams({
      tbt: token,
      tracker: reference,
      environment: settings.environment,
      source: "hosted",
      redirect_url: redirectUrl,
      cancel_url: cancelUrl,
      order_id: orderId,
    });
    return { reference, url: `${settings.checkout}/embedded/?${query}` };
  },

  async fetchPaymentState(reference) {
    if (!TRACKER_PATTERN.test(reference)) return "unpaid";
    // The reporter returns the tracker itself: { token, state, ... } (checked against the sandbox, December 2026).
    const tracker = (await request("GET", `/reporter/api/v1/payments/${encodeURIComponent(reference)}`)) as { token?: unknown; state?: unknown } | null;
    // Paid only when Safepay names this exact payment and says it has ended.
    return tracker?.token === reference && tracker.state === "TRACKER_ENDED" ? "paid" : "unpaid";
  },
};

function matches(secret: string, message: string, signature: string) {
  const expected = Buffer.from(createHmac("sha512", secret).update(message, "utf8").digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/**
 * Checks the X-SFPY-SIGNATURE header of a webhook: hex HMAC-SHA512 of the request body,
 * keyed with the endpoint's shared secret. Like Safepay's SDK, the raw body is tried
 * first and then its compact JSON form. A valid webhook is still only a prompt to ask
 * Safepay for the payment's state; it is never taken as proof of payment by itself.
 */
export function verifySafepayWebhook(rawBody: string, signature: string | null, secret = process.env.SAFEPAY_WEBHOOK_SECRET?.trim()) {
  const given = signature?.trim().toLowerCase();
  if (!secret || !given) return false;
  if (matches(secret, rawBody, given)) return true;
  try {
    const compact = JSON.stringify(JSON.parse(rawBody));
    return compact !== rawBody && matches(secret, compact, given);
  } catch {
    return false;
  }
}
