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

export type ChangePasswordOutcome =
  | { state: "success" }
  | { state: "wrong-current" }
  | { state: "same-password" }
  | { state: "password-not-set" }
  | { state: "invalid" }
  | { state: "rate-limited" }
  | { state: "csrf" }
  | { state: "uncertain" };

/**
 * POST /auth/change-password — the backend verifies the current
 * password, applies the register/reset policy, revokes every other
 * session and keeps this one. Passwords travel only in this
 * server-action call and the server-to-server backend hop.
 */
export async function changePasswordAction(
  currentPassword: string,
  newPassword: string,
  csrfToken: string,
): Promise<ChangePasswordOutcome> {
  if (
    typeof currentPassword !== "string" ||
    currentPassword.length === 0 ||
    currentPassword.length > 256 ||
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    newPassword.length > 256
  )
    return { state: "invalid" };
  try {
    const requestHeaders = await headers();
    const request = new Request("http://session.internal/change-password", {
      method: "POST",
      headers: {
        origin: requestHeaders.get("origin") ?? "",
        "x-csrf-token": csrfToken,
      },
    });
    const response = await handleAuthenticatedMutation(request, ({ mutate }) =>
      mutate("/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    );
    if (response.ok) return { state: "success" };
    if (response.status === 401) return { state: "wrong-current" };
    if (response.status === 429) return { state: "rate-limited" };
    if (response.status === 400) {
      let code: unknown;
      try {
        code = ((await response.json()) as { code?: unknown }).code;
      } catch {
        code = undefined;
      }
      if (code === "PASSWORD_NOT_SET") return { state: "password-not-set" };
      return newPassword === currentPassword
        ? { state: "same-password" }
        : { state: "invalid" };
    }
    return { state: "uncertain" };
  } catch (error) {
    return error instanceof CsrfError
      ? { state: "csrf" }
      : { state: "uncertain" };
  }
}
