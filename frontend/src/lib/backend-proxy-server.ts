import "server-only";
import { headers } from "next/headers";
import { buildBackendProxyHeaders } from "./proxy-headers.ts";

/**
 * Server-only: proxy headers (client IP + shared secret) for backend calls
 * made inside a request scope. Outside a request scope (static generation)
 * headers() throws; then only the secret is sent and the backend falls back
 * to the socket address for rate limiting.
 */
export async function backendProxyHeaders(): Promise<Record<string, string>> {
  try {
    const requestHeaders = await headers();
    return buildBackendProxyHeaders((name) => requestHeaders.get(name));
  } catch {
    return buildBackendProxyHeaders(() => null);
  }
}
