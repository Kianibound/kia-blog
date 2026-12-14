import "server-only";
import { cache } from "react";
import type { PublicAccount } from "../auth/current-user";
import {
  parseAdminUserPage,
  type AdminUserPage,
  type AdminUserRole,
} from "../admin-authors-contract";
import { UnauthenticatedError } from "../session/errors";
import { readAuthenticated } from "../session/server";

export const ADMIN_USERS_PAGE_SIZE = 10;
/** The authors roster is read in one page through the same endpoint. */
export const ADMIN_AUTHORS_LIMIT = 100;

export type AdminUsersResult =
  | { status: "success"; page: AdminUserPage }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "unavailable" };

/**
 * One cached GET /admin/users read per (page, limit, role) per request, so
 * the authors screen, the users tab and their prefetches never double-fetch
 * the same payload. Primitive cache keys only; the role gate runs outside.
 */
const loadAdminUsersPage = cache(
  async (
    page: number,
    limit: number,
    role: AdminUserRole | "",
  ): Promise<AdminUsersResult> => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (role) params.set("role", role);
      const result = await readAuthenticated(async ({ read }) => {
        const response = await read(`/admin/users?${params}`);
        if (response.status === 401)
          return { status: "unauthenticated" } as const;
        if (response.status === 403) return { status: "forbidden" } as const;
        if (!response.ok) return { status: "unavailable" } as const;
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          return { status: "unavailable" } as const;
        }
        const parsed = parseAdminUserPage(payload, page, limit);
        return parsed
          ? ({ status: "success", page: parsed } as const)
          : ({ status: "unavailable" } as const);
      });
      return result ?? { status: "unauthenticated" };
    } catch (error) {
      return error instanceof UnauthenticatedError
        ? { status: "unauthenticated" }
        : { status: "unavailable" };
    }
  },
);

/** ADMIN users tab page, optionally filtered to one role. */
export async function loadAdminUsers(
  account: PublicAccount,
  page: number,
  role?: AdminUserRole,
): Promise<AdminUsersResult> {
  if (account.user.role !== "ADMIN") return { status: "forbidden" };
  return loadAdminUsersPage(page, ADMIN_USERS_PAGE_SIZE, role ?? "");
}

/** Raw paginated read for the authors roster (role=AUTHOR, one big page). */
export async function loadAdminUsersRaw(
  account: PublicAccount,
  page: number,
  limit: number,
  role: AdminUserRole,
): Promise<AdminUsersResult> {
  if (account.user.role !== "ADMIN") return { status: "forbidden" };
  return loadAdminUsersPage(page, limit, role);
}
