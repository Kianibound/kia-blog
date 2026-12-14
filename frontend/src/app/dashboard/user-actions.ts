"use server";

import { headers } from "next/headers";
import {
  adminUserFailure,
  parseAdminUser,
  type AdminUserDeleteOutcome,
  type AdminUserMutationOutcome,
} from "@/lib/admin-authors-contract";
import { revalidatePath } from "next/cache";
import { CsrfError, handleAuthenticatedMutation } from "@/lib/session/server";

/** Dashboard sections that render user rows/counts. */
function revalidateDashboardUsers() {
  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard/authors");
  revalidatePath("/dashboard");
}

async function mutationRequest(csrfToken: string): Promise<Request> {
  const requestHeaders = await headers();
  return new Request("http://session.internal/admin-users", {
    method: "POST",
    headers: {
      origin: requestHeaders.get("origin") ?? "",
      "x-csrf-token": csrfToken,
    },
  });
}

function isUserId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * PATCH /admin/users/:id/block|unblock. Nest refuses ADMIN/AUTHOR targets
 * and the acting admin; the returned row must show the expected state.
 */
async function toggleUserBlock(
  id: string,
  csrfToken: string,
  action: "block" | "unblock",
): Promise<AdminUserMutationOutcome> {
  if (!isUserId(id)) return { state: "failure", reason: "validation" };
  try {
    const response = await handleAuthenticatedMutation(
      await mutationRequest(csrfToken),
      ({ mutate }) =>
        mutate(`/admin/users/${encodeURIComponent(id)}/${action}`, {
          method: "PATCH",
        }),
    );
    if (response.status >= 500) return { state: "uncertain" };
    if (!response.ok)
      return { state: "failure", reason: adminUserFailure(response.status) };
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { state: "uncertain" };
    }
    const user = parseAdminUser(payload);
    if (
      !user ||
      user.id !== id ||
      Boolean(user.disabledAt) !== (action === "block")
    )
      return { state: "uncertain" };
    revalidateDashboardUsers();
    return { state: "success", user };
  } catch (error) {
    return error instanceof CsrfError
      ? { state: "csrf" }
      : { state: "uncertain" };
  }
}

export async function blockUserAction(
  id: string,
  csrfToken: string,
): Promise<AdminUserMutationOutcome> {
  return toggleUserBlock(id, csrfToken, "block");
}

export async function unblockUserAction(
  id: string,
  csrfToken: string,
): Promise<AdminUserMutationOutcome> {
  return toggleUserBlock(id, csrfToken, "unblock");
}

/** DELETE /admin/users/:id; Nest hard-deletes USER accounts only. */
export async function deleteUserAction(
  id: string,
  csrfToken: string,
): Promise<AdminUserDeleteOutcome> {
  if (!isUserId(id)) return { state: "failure", reason: "validation" };
  try {
    const response = await handleAuthenticatedMutation(
      await mutationRequest(csrfToken),
      ({ mutate }) =>
        mutate(`/admin/users/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    );
    if (response.status >= 500) return { state: "uncertain" };
    if (!response.ok)
      return { state: "failure", reason: adminUserFailure(response.status) };
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { state: "uncertain" };
    }
    // Success only when Nest confirms the exact id that was deleted.
    if (
      typeof payload !== "object" ||
      payload === null ||
      (payload as { id?: unknown }).id !== id
    )
      return { state: "uncertain" };
    revalidateDashboardUsers();
    // The deleted user's comments/bookmarks also leave public pages.
    revalidatePath("/posts/[slug]", "page");
    return { state: "success" };
  } catch (error) {
    return error instanceof CsrfError
      ? { state: "csrf" }
      : { state: "uncertain" };
  }
}
