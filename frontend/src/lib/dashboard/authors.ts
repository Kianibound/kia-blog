import "server-only";
import type { PublicAccount } from "../auth/current-user";
import type { AdminAuthorRecord } from "../admin-authors-contract";
import { ADMIN_AUTHORS_LIMIT, loadAdminUsersRaw } from "./users";

export type AdminAuthorsResult =
  | { status: "success"; authors: AdminAuthorRecord[] }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "unavailable" };

/**
 * Nest exposes ADMIN author rows through GET /admin/users?role=AUTHOR (there
 * is no dedicated authors list endpoint). The read shares the React-cached
 * users loader, so authors and users screens never double-fetch.
 *
 * The roster pages through ALL authors (100 per page) instead of
 * silently truncating at the first page, and asserts every row's role:
 * a non-AUTHOR row means the filter contract broke -> unavailable.
 */
export async function loadAdminAuthors(
  account: PublicAccount,
): Promise<AdminAuthorsResult> {
  const authors: AdminAuthorRecord[] = [];
  let page = 1;
  for (;;) {
    const result = await loadAdminUsersRaw(
      account,
      page,
      ADMIN_AUTHORS_LIMIT,
      "AUTHOR",
    );
    if (result.status !== "success") return result;
    for (const user of result.page.data) {
      if (user.role !== "AUTHOR") return { status: "unavailable" };
      authors.push({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        disabledAt: user.disabledAt,
        postStats: user.postStats,
      });
    }
    if (page >= result.page.meta.totalPages) break;
    page += 1;
  }
  return { status: "success", authors };
}
