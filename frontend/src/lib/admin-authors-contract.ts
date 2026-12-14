/** Pure contract helpers for the live Nest ADMIN author endpoints. */

export type AdminAuthorRecord = {
  id: string;
  name: string | null;
  email: string;
  username: string;
  disabledAt: string | null;
};

export type AdminUserRole = "USER" | "AUTHOR" | "ADMIN";

/** Any account row from GET /admin/users, with its role and content counts. */
export type AdminUserRecord = {
  id: string;
  name: string | null;
  email: string;
  username: string;
  avatarUrl: string | null;
  /** Null only for legacy rows without a role; treated as a regular user. */
  role: AdminUserRole | null;
  disabledAt: string | null;
  createdAt: string;
  counts: {
    comments: number;
    bookmarks: number;
    posts: number;
    postLikes: number;
    media: number;
    repliesReceived: number;
  };
};

export type AdminUserPage = {
  data: AdminUserRecord[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

export type AuthorFailureReason =
  | "duplicate"
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "unavailable"
  | "protocol";

export type AuthorMutationOutcome =
  | { state: "success"; author: AdminAuthorRecord }
  | { state: "failure"; reason: AuthorFailureReason }
  | { state: "csrf" }
  | { state: "uncertain" };

export type AdminUserMutationOutcome =
  | { state: "success"; user: AdminUserRecord }
  | { state: "failure"; reason: AuthorFailureReason }
  | { state: "csrf" }
  | { state: "uncertain" };

export type AdminUserDeleteOutcome =
  | { state: "success" }
  | { state: "failure"; reason: AuthorFailureReason }
  | { state: "csrf" }
  | { state: "uncertain" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** ADMIN list entries are only trusted when they are AUTHOR accounts. */
export function parseAdminAuthor(value: unknown): AdminAuthorRecord | null {
  if (!isRecord(value) || !isRecord(value.role)) return null;
  if (!nonEmpty(value.id) || !nonEmpty(value.email) || !nonEmpty(value.username))
    return null;
  if (!(value.name === null || typeof value.name === "string")) return null;
  if (!(value.disabledAt === null || typeof value.disabledAt === "string"))
    return null;
  if (value.role.name !== "AUTHOR") return null;
  return {
    id: value.id,
    name: value.name,
    email: value.email,
    username: value.username,
    disabledAt: value.disabledAt,
  };
}

/**
 * GET /admin/users?role=AUTHOR returns the paginated wrapper. Every row
 * must actually be an AUTHOR: a non-AUTHOR row means the filter contract
 * broke, so the whole payload is rejected rather than silently filtered.
 */
export function parseAdminAuthorList(value: unknown): AdminAuthorRecord[] | null {
  if (!isRecord(value) || !Array.isArray(value.data)) return null;
  const authors: AdminAuthorRecord[] = [];
  for (const item of value.data) {
    if (!isRecord(item) || !isRecord(item.role)) return null;
    if (item.role.name !== "AUTHOR") return null;
    const author = parseAdminAuthor(item);
    if (!author) return null;
    authors.push(author);
  }
  return authors;
}

function nonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** One GET /admin/users row; any malformed field rejects the row. */
export function parseAdminUser(value: unknown): AdminUserRecord | null {
  if (!isRecord(value)) return null;
  if (!(value.role === null || isRecord(value.role))) return null;
  const role = value.role === null ? null : value.role.name;
  if (role !== null && role !== "USER" && role !== "AUTHOR" && role !== "ADMIN")
    return null;
  if (!nonEmpty(value.id) || !nonEmpty(value.email) || !nonEmpty(value.username))
    return null;
  if (!(value.name === null || typeof value.name === "string")) return null;
  if (!(value.avatarUrl === null || typeof value.avatarUrl === "string"))
    return null;
  if (!(value.disabledAt === null || typeof value.disabledAt === "string"))
    return null;
  if (!nonEmpty(value.createdAt)) return null;
  if (!isRecord(value._count)) return null;
  const { comments, bookmarks, posts, postLikes, media, repliesReceived } =
    value._count;
  if (
    !nonNegativeInt(comments) ||
    !nonNegativeInt(bookmarks) ||
    !nonNegativeInt(posts) ||
    !nonNegativeInt(postLikes) ||
    !nonNegativeInt(media) ||
    !nonNegativeInt(repliesReceived)
  )
    return null;
  return {
    id: value.id,
    name: value.name,
    email: value.email,
    username: value.username,
    avatarUrl: value.avatarUrl,
    role,
    disabledAt: value.disabledAt,
    createdAt: value.createdAt,
    counts: { comments, bookmarks, posts, postLikes, media, repliesReceived },
  };
}

/**
 * Paginated GET /admin/users payload. Meta must echo the requested page and
 * limit; any malformed row rejects the whole payload.
 */
export function parseAdminUserPage(
  value: unknown,
  page: number,
  limit: number,
): AdminUserPage | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.meta))
    return null;
  const meta = value.meta;
  if (
    meta.page !== page ||
    meta.limit !== limit ||
    !nonNegativeInt(meta.total) ||
    meta.totalPages !== Math.ceil(meta.total / limit) ||
    value.data.length > limit
  )
    return null;
  const data: AdminUserRecord[] = [];
  for (const item of value.data) {
    const user = parseAdminUser(item);
    if (!user) return null;
    data.push(user);
  }
  return {
    data,
    meta: { page, limit, total: meta.total, totalPages: meta.totalPages },
  };
}

/** POST /admin/authors status mapping; 409 is a duplicate email or username. */
export function createAuthorFailure(status: number): AuthorFailureReason {
  if (status === 409) return "duplicate";
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status >= 500) return "unavailable";
  return "protocol";
}

/** PATCH activate/deactivate and block/unblock/delete status mapping. */
export function adminAccountFailure(status: number): AuthorFailureReason {
  if (status === 404) return "not-found";
  if (status === 409) return "conflict";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 400 || status === 422) return "validation";
  if (status >= 500) return "unavailable";
  return "protocol";
}

export const deactivateAuthorFailure = adminAccountFailure;
export const activateAuthorFailure = adminAccountFailure;
export const adminUserFailure = adminAccountFailure;
