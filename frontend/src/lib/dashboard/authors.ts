import "server-only";
import type { PublicAccount } from "../auth/current-user";
import {
  parseAdminAuthorList,
  parseAdminUserList,
  type AdminAuthorRecord,
  type AdminUserRecord,
} from "../admin-authors-contract";
import { UnauthenticatedError } from "../session/errors";
import { readAuthenticated } from "../session/server";

export type AdminAuthorsResult =
  | { status: "success"; authors: AdminAuthorRecord[] }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "unavailable" };

export type AdminUsersResult =
  | { status: "success"; users: AdminUserRecord[] }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "unavailable" };

/**
 * Nest exposes ADMIN author rows through GET /admin/users (there is no
 * dedicated authors list endpoint); USER and ADMIN rows are filtered out.
 */
export async function loadAdminAuthors(
  account: PublicAccount,
): Promise<AdminAuthorsResult> {
  if (account.user.role !== "ADMIN") return { status: "forbidden" };
  try {
    const result = await readAuthenticated(async ({ read }) => {
      const response = await read("/admin/users");
      if (response.status === 401) return { status: "unauthenticated" } as const;
      if (response.status === 403) return { status: "forbidden" } as const;
      if (!response.ok) return { status: "unavailable" } as const;
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return { status: "unavailable" } as const;
      }
      const authors = parseAdminAuthorList(payload);
      return authors
        ? ({ status: "success", authors } as const)
        : ({ status: "unavailable" } as const);
    });
    return result ?? { status: "unauthenticated" };
  } catch (error) {
    return error instanceof UnauthenticatedError
      ? { status: "unauthenticated" }
      : { status: "unavailable" };
  }
}

/**
 * Same GET /admin/users payload as loadAdminAuthors, but every account row
 * is kept with its role, for the admin "all users" section.
 */
export async function loadAdminUsers(
  account: PublicAccount,
): Promise<AdminUsersResult> {
  if (account.user.role !== "ADMIN") return { status: "forbidden" };
  try {
    const result = await readAuthenticated(async ({ read }) => {
      const response = await read("/admin/users");
      if (response.status === 401) return { status: "unauthenticated" } as const;
      if (response.status === 403) return { status: "forbidden" } as const;
      if (!response.ok) return { status: "unavailable" } as const;
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return { status: "unavailable" } as const;
      }
      const users = parseAdminUserList(payload);
      return users
        ? ({ status: "success", users } as const)
        : ({ status: "unavailable" } as const);
    });
    return result ?? { status: "unauthenticated" };
  } catch (error) {
    return error instanceof UnauthenticatedError
      ? { status: "unauthenticated" }
      : { status: "unavailable" };
  }
}
