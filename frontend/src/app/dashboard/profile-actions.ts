"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { parseProfile, profileFailure, type ProfileOutcome } from "@/lib/profile-contract";
import { CsrfError, handleAuthenticatedMutation } from "@/lib/session/server";

/** Display-name rules mirror Nest: trimmed, 2-60 characters. */
function displayNameIsValid(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.replace(/\s+/g, " ").trim().length >= 2 &&
    name.replace(/\s+/g, " ").trim().length <= 60
  );
}

/**
 * PATCH /users/me/profile — updates the name shown in the navbar, author
 * box and comments. Public pages revalidate so the author box refreshes.
 */
export async function updateDisplayNameAction(
  name: string,
  csrfToken: string,
): Promise<ProfileOutcome> {
  if (!displayNameIsValid(name))
    return { state: "failure", reason: "invalid" };
  try {
    const requestHeaders = await headers();
    const request = new Request("http://session.internal/profile", {
      method: "POST",
      headers: {
        origin: requestHeaders.get("origin") ?? "",
        "x-csrf-token": csrfToken,
      },
    });
    const response = await handleAuthenticatedMutation(request, ({ mutate }) =>
      mutate("/users/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.replace(/\s+/g, " ").trim() }),
      }),
    );
    if (response.status >= 500) return { state: "uncertain" };
    if (!response.ok)
      return { state: "failure", reason: profileFailure(response.status) };
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { state: "uncertain" };
    }
    const profile = parseProfile(payload);
    if (!profile) return { state: "uncertain" };
    revalidatePath("/", "layout");
    return { state: "success", profile };
  } catch (error) {
    return error instanceof CsrfError
      ? { state: "csrf" }
      : { state: "uncertain" };
  }
}
