/**
 * Pure helpers for forwarding the real client IP to the Nest backend.
 *
 * The browser only ever talks to this Next.js server, so without forwarding
 * the backend would see one shared egress IP for every visitor and its
 * per-IP rate limits (login, register, contact) would punish everyone for
 * one abuser. The backend must only trust `x-client-ip` when the request
 * also carries the shared `x-proxy-secret`; the secret is a server-only env
 * var (never NEXT_PUBLIC_*) and is omitted entirely when unset, in which
 * case the backend falls back to the socket address.
 */

export type HeaderGetter = (name: string) => string | null | undefined;

// Loose IP shape check (IPv4 dotted quad or IPv6 with colons, optional zone
// stripped by the platform). This only guards against header garbage being
// forwarded verbatim; the backend re-validates before trusting it.
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-fA-F:]+$/;

export function isPlausibleIp(value: string): boolean {
  if (value.length === 0 || value.length > 45) return false;
  if (IPV4.test(value))
    return value.split(".").every((part) => Number(part) <= 255);
  return value.includes(":") && IPV6.test(value);
}

/**
 * First hop of x-forwarded-for is the original client as seen by the edge
 * (Vercel overwrites/appends this header, so a browser cannot spoof the
 * first entry through it). Falls back to x-real-ip.
 */
export function clientIpFromHeaders(get: HeaderGetter): string | null {
  const forwarded = get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim() ?? "";
    if (isPlausibleIp(first)) return first;
  }
  const realIp = get("x-real-ip")?.trim() ?? "";
  return isPlausibleIp(realIp) ? realIp : null;
}

export function buildBackendProxyHeaders(
  get: HeaderGetter,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const clientIp = clientIpFromHeaders(get);
  if (clientIp) headers["x-client-ip"] = clientIp;
  const secret = env.PROXY_SHARED_SECRET;
  if (secret && secret.trim().length > 0)
    headers["x-proxy-secret"] = secret;
  return headers;
}
