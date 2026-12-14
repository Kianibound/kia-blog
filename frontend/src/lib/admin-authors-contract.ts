/** Pure contract helpers for the live Nest ADMIN author endpoints. */

/** Per-author article stats from GET /admin/users (الف۱ card). */
export type AuthorPostStats = {
  total: number;
  published: number;
  drafts: number;
  latestPost: {
    title: string;
    slug: string;
    status: "DRAFT" | "PUBLISHED" | "DEPRECATED";
    updatedAt: string;
  } | null;
};

export type AdminAuthorRecord = {
  id: string;
  name: string | null;
  email: string;
  username: string;
  disabledAt: string | null;
  /** Null when the backend predates postStats (deploy-order tolerance). */
  postStats: AuthorPostStats | null;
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
  postStats: AuthorPostStats | null;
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

function nonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/**
 * postStats is optional on the wire (older backends omit it -> null, the
 * card hides its stats), but a present-yet-malformed value rejects the row.
 * Returns undefined for malformed, null for absent.
 */
export function parseAuthorPostStats(
  value: unknown,
): AuthorPostStats | null | undefined {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) return undefined;
  const { total, published, drafts, latestPost } = value;
  if (!nonNegativeInt(total) || !nonNegativeInt(published) || !nonNegativeInt(drafts))
    return undefined;
  if (published + drafts > total) return undefined;
  if (latestPost === null) return { total, published, drafts, latestPost: null };
  if (!isRecord(latestPost)) return undefined;
  if (!nonEmpty(latestPost.title) || !nonEmpty(latestPost.slug)) return undefined;
  if (
    latestPost.status !== "DRAFT" &&
    latestPost.status !== "PUBLISHED" &&
    latestPost.status !== "DEPRECATED"
  )
    return undefined;
  if (!nonEmpty(latestPost.updatedAt)) return undefined;
  return {
    total,
    published,
    drafts,
    latestPost: {
      title: latestPost.title,
      slug: latestPost.slug,
      status: latestPost.status,
      updatedAt: latestPost.updatedAt,
    },
  };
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
  const postStats = parseAuthorPostStats(value.postStats);
  if (postStats === undefined) return null;
  return {
    id: value.id,
    name: value.name,
    email: value.email,
    username: value.username,
    disabledAt: value.disabledAt,
    postStats,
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
  const postStats = parseAuthorPostStats(value.postStats);
  if (postStats === undefined) return null;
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
    postStats,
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
