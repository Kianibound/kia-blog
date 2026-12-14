import assert from "node:assert/strict";
import test from "node:test";
import {
  activateAuthorFailure,
  adminUserFailure,
  createAuthorFailure,
  deactivateAuthorFailure,
  parseAdminAuthor,
  parseAdminAuthorList,
  parseAdminUser,
  parseAdminUserPage,
} from "../src/lib/admin-authors-contract.ts";
import { validateAuthorCreateInput } from "../src/lib/author-form-contract.ts";

const author = {
  id: "author-1",
  name: "سارا",
  email: "sara@example.test",
  username: "sara",
  role: { name: "AUTHOR" },
  disabledAt: null,
};

const adminUser = {
  id: "admin-1",
  name: "مدیر",
  email: "admin@example.test",
  username: "admin",
  role: { name: "ADMIN" },
  disabledAt: null,
};

test("admin author parsing accepts AUTHOR rows and rejects other roles", () => {
  assert.deepEqual(parseAdminAuthor(author), {
    id: "author-1",
    name: "سارا",
    email: "sara@example.test",
    username: "sara",
    disabledAt: null,
    postStats: null,
  });
  assert.equal(parseAdminAuthor(adminUser), null);
  assert.equal(parseAdminAuthor({ ...author, id: "" }), null);
  assert.equal(parseAdminAuthor({ ...author, role: { name: "USER" } }), null);
  assert.equal(parseAdminAuthor({ ...author, disabledAt: 12 }), null);
  assert.equal(parseAdminAuthor(null), null);
});

test("the ADMIN authors roster reads the paginated wrapper and asserts every row is an AUTHOR", () => {
  const users = [
    { ...author },
    { ...author, id: "author-2", name: null, username: "nima", disabledAt: "2026-02-01T10:00:00.000Z" },
  ];
  const page = { data: users, meta: { page: 1, limit: 100, total: 2, totalPages: 1 } };
  assert.deepEqual(
    parseAdminAuthorList(page)?.map((item) => item.id),
    ["author-1", "author-2"],
  );
  assert.deepEqual(parseAdminAuthorList({ data: [], meta: page.meta }), []);
  assert.equal(parseAdminAuthorList(users), null);
  // A non-AUTHOR row breaks the role=AUTHOR filter contract: reject all.
  assert.equal(
    parseAdminAuthorList({ ...page, data: [{ ...adminUser }, ...users] }),
    null,
  );
  assert.equal(
    parseAdminAuthorList({ ...page, data: [users[0], { ...author, email: "" }] }),
    null,
  );
});

const userRow = {
  id: "user-1",
  name: null,
  email: "reader@example.test",
  username: "reader",
  avatarUrl: "https://res.cloudinary.com/demo/image/upload/v1/avatar.png",
  emailVerified: true,
  role: { name: "USER" },
  disabledAt: null,
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
  _count: { comments: 2, bookmarks: 3, posts: 0, postLikes: 5, media: 1, repliesReceived: 4 },
};

test("admin user rows carry avatar, role, status date and delete counts", () => {
  assert.deepEqual(parseAdminUser(userRow), {
    id: "user-1",
    name: null,
    email: "reader@example.test",
    username: "reader",
    avatarUrl: "https://res.cloudinary.com/demo/image/upload/v1/avatar.png",
    role: "USER",
    disabledAt: null,
    createdAt: "2026-01-01T10:00:00.000Z",
    counts: { comments: 2, bookmarks: 3, posts: 0, postLikes: 5, media: 1, repliesReceived: 4 },
    postStats: null,
  });
  assert.equal(parseAdminUser({ ...userRow, role: null })?.role, null);
  assert.equal(parseAdminUser({ ...userRow, role: { name: "SUPERUSER" } }), null);
  assert.equal(parseAdminUser({ ...userRow, avatarUrl: 12 }), null);
  assert.equal(parseAdminUser({ ...userRow, _count: { comments: -1, bookmarks: 0, posts: 0, postLikes: 0, media: 0, repliesReceived: 0 } }), null);
  assert.equal(parseAdminUser({ ...userRow, _count: { comments: 0, bookmarks: 0, posts: 0 } }), null);
  assert.equal(parseAdminUser({ ...userRow, _count: undefined }), null);
});

test("admin user pages validate meta against the requested page and limit", () => {
  const meta = { page: 2, limit: 10, total: 21, totalPages: 3 };
  const parsed = parseAdminUserPage({ data: [userRow], meta }, 2, 10);
  assert.equal(parsed?.data[0].id, "user-1");
  assert.deepEqual(parsed?.meta, meta);
  assert.equal(parseAdminUserPage({ data: [userRow], meta }, 1, 10), null);
  assert.equal(
    parseAdminUserPage({ data: [], meta: { ...meta, totalPages: 9 } }, 2, 10),
    null,
  );
  assert.equal(parseAdminUserPage([userRow], 1, 10), null);
});

test("Nest status failures map to distinct Persian-facing reasons", () => {
  assert.equal(createAuthorFailure(409), "duplicate");
  assert.equal(createAuthorFailure(400), "validation");
  assert.equal(createAuthorFailure(422), "validation");
  assert.equal(createAuthorFailure(401), "unauthorized");
  assert.equal(createAuthorFailure(403), "forbidden");
  assert.equal(createAuthorFailure(404), "not-found");
  assert.equal(createAuthorFailure(503), "unavailable");
  assert.equal(createAuthorFailure(418), "protocol");

  assert.equal(deactivateAuthorFailure(404), "not-found");
  assert.equal(deactivateAuthorFailure(409), "conflict");
  assert.equal(deactivateAuthorFailure(401), "unauthorized");
  assert.equal(deactivateAuthorFailure(403), "forbidden");
  assert.equal(deactivateAuthorFailure(503), "unavailable");

  assert.equal(activateAuthorFailure(404), "not-found");
  assert.equal(activateAuthorFailure(409), "conflict");
  assert.equal(activateAuthorFailure(403), "forbidden");
  assert.equal(adminUserFailure(404), "not-found");
  assert.equal(adminUserFailure(409), "conflict");
  assert.equal(adminUserFailure(401), "unauthorized");
});

test("initial password validation mirrors the exact Nest policy", () => {
  const base = { name: "نویسنده", email: "author@example.test" };
  const invalid = (password) =>
    validateAuthorCreateInput({ ...base, password }).password;

  assert.equal(invalid("Secret1!"), undefined);
  assert.ok(invalid("Secret1"));
  assert.ok(invalid("SECRET!"));
  assert.ok(invalid("Secret!"));
  assert.ok(invalid("Secret 1!"));
  assert.ok(invalid("گذرواژه1!"));
  assert.ok(invalid(""));
});

test("author fields are trimmed requirements, not credentials", () => {
  const errors = validateAuthorCreateInput({
    name: "   ",
    email: "not-an-email",
    password: "Secret1!",
  });
  assert.equal(errors.name, "required");
  assert.equal(errors.email, "format");
  assert.equal(errors.password, undefined);
  assert.deepEqual(
    validateAuthorCreateInput({
      name: "نویسنده",
      email: "author@example.test",
      password: "Secret1!",
    }),
    {},
  );
});

test("author postStats parse, tolerate absence, reject malformed values", () => {
  const postStats = {
    total: 13,
    published: 9,
    drafts: 3,
    latestPost: {
      title: "آخرین مقاله",
      slug: "latest-post",
      status: "DRAFT",
      updatedAt: "2026-12-10T10:00:00.000Z",
    },
  };
  assert.deepEqual(parseAdminAuthor({ ...author, postStats })?.postStats, postStats);
  assert.deepEqual(
    parseAdminUser({ ...userRow, postStats: { total: 0, published: 0, drafts: 0, latestPost: null } })
      ?.postStats,
    { total: 0, published: 0, drafts: 0, latestPost: null },
  );
  // Older backend without the field: stats are null, row still trusted.
  assert.equal(parseAdminAuthor(author)?.postStats, null);
  assert.equal(parseAdminUser(userRow)?.postStats, null);
  // Present but malformed: reject the row.
  assert.equal(parseAdminAuthor({ ...author, postStats: { total: -1, published: 0, drafts: 0, latestPost: null } }), null);
  assert.equal(parseAdminAuthor({ ...author, postStats: { total: 1, published: 2, drafts: 0, latestPost: null } }), null);
  assert.equal(
    parseAdminAuthor({ ...author, postStats: { ...postStats, latestPost: { ...postStats.latestPost, status: "ARCHIVED" } } }),
    null,
  );
  assert.equal(parseAdminUser({ ...userRow, postStats: "nope" }), null);
});
