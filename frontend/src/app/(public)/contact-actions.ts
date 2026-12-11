"use server";

import { loadApiBaseUrl } from "@/lib/session/config";

export type ContactActionResult = { status: "success" } | { status: "error" };

export async function sendContactMessageAction(input: {
  name: string;
  email: string;
  message: string;
}): Promise<ContactActionResult> {
  try {
    const response = await fetch(new URL("/contact", loadApiBaseUrl()), {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
      cache: "no-store",
      signal: AbortSignal.timeout(35_000),
    });
    return response.ok ? { status: "success" } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}
