"use server";

import { headers } from "next/headers";
import { loadApiBaseUrl, loadAppOrigin } from "@/lib/session/config";
import { assertSameOrigin } from "@/lib/session/csrf";
import { validateContactInput } from "@/lib/contact-contract";
import { backendProxyHeaders } from "@/lib/backend-proxy-server";

export type ContactActionResult = { status: "success" } | { status: "error" };

/**
 * Unauthenticated mutation: explicit Origin check (on top of Next's
 * built-in server-action check), backend-matching length caps and CRLF
 * rejection, and a single generic error for every failure mode so the
 * response never reveals which check failed or what the backend said.
 */
export async function sendContactMessageAction(input: {
  name: string;
  email: string;
  message: string;
}): Promise<ContactActionResult> {
  try {
    const requestHeaders = await headers();
    assertSameOrigin(requestHeaders.get("origin"), loadAppOrigin());
    const validated = validateContactInput(input);
    if (!validated) return { status: "error" };
    const response = await fetch(new URL("/contact", loadApiBaseUrl()), {
      method: "POST",
      headers: {
        ...(await backendProxyHeaders()),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(validated),
      cache: "no-store",
      signal: AbortSignal.timeout(35_000),
    });
    return response.ok ? { status: "success" } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}
