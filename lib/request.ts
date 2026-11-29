import { headers } from "next/headers";

/**
 * Best-effort client address for rate limiting. It is only used as a throttling
 * key, never for authorization.
 *
 * Headers written by the hosting platform or reverse proxy are preferred, because a
 * client cannot set them: Vercel overwrites x-vercel-forwarded-for and x-real-ip,
 * and Nginx conventionally sets X-Real-IP from the socket address. The first entry of
 * X-Forwarded-For is the fallback; a proxy that appends to that header instead of
 * replacing it lets the client choose its own value, which would defeat per-address limits.
 *
 * Other hosts use their own header (Netlify: x-nf-client-connection-ip). Name it in
 * TRUSTED_IP_HEADER and it is read first. Only name a header the host itself overwrites.
 */
export async function clientIp() {
  const list = await headers();
  const first = (name: string) => list.get(name)?.split(",")[0]?.trim() || "";
  const trusted = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  const fromHost = trusted && /^[a-z0-9-]{1,64}$/.test(trusted) ? first(trusted) : "";
  return (fromHost || first("x-vercel-forwarded-for") || first("x-real-ip") || first("x-forwarded-for") || "unknown").slice(0, 64);
}
