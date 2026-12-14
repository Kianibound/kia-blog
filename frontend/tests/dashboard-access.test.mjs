import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessDashboard,
  dashboardDestination,
  dashboardDestinations,
  dashboardLoginHref,
  dashboardSectionMeta,
  toDashboardIdentity,
} from "../src/lib/dashboard/access.ts";

const roles = ["USER", "AUTHOR", "ADMIN"];

test("dashboard navigation is role-specific and never includes other roles' sections", () => {
  const user = dashboardDestinations("USER").map((item) => item.href);
  const author = dashboardDestinations("AUTHOR").map((item) => item.href);
  const admin = dashboardDestinations("ADMIN").map((item) => item.href);

  assert.deepEqual(user, ["/dashboard/bookmarks", "/dashboard/my-comments", "/dashboard/avatar"]);
  assert.deepEqual(author, ["/dashboard", "/dashboard/posts", "/dashboard/posts/new", "/dashboard/bookmarks", "/dashboard/my-comments", "/dashboard/avatar"]);
  assert.deepEqual(admin, ["/dashboard", "/dashboard/posts", "/dashboard/posts/new", "/dashboard/comments", "/dashboard/authors", "/dashboard/users", "/dashboard/categories", "/dashboard/bookmarks", "/dashboard/my-comments", "/dashboard/avatar"]);
  for (const href of ["/dashboard/comments", "/dashboard/categories", "/dashboard/authors", "/dashboard/users"]) {
    assert.ok(admin.includes(href));
    assert.ok(!author.includes(href));
    assert.ok(!user.includes(href));
  }
});

test("cross-role and deep-link authorization is denied server-side", () => {
  const allowed = {
    USER: [[], ["bookmarks"], ["my-comments"], ["avatar"]],
    AUTHOR: [[], ["workspace"], ["posts"], ["posts", "new"], ["bookmarks"], ["my-comments"], ["avatar"]],
    ADMIN: [[], ["workspace"], ["posts"], ["posts", "new"], ["comments"], ["categories"], ["tags"], ["authors"], ["authors", "new"], ["users"], ["bookmarks"], ["my-comments"], ["avatar"]],
  };
  const allSections = [[], ["workspace"], ["posts"], ["posts", "new"], ["comments"], ["categories"], ["tags"], ["authors"], ["authors", "new"], ["users"], ["bookmarks"], ["my-comments"], ["avatar"]];

  for (const role of roles) {
    const allowedKeys = new Set(allowed[role].map((section) => section.join("/")));
    for (const section of allSections) {
      assert.equal(
        canAccessDashboard(role, section),
        allowedKeys.has(section.join("/")),
        `${role} access mismatch for /${section.join("/")}`,
      );
    }
  }
  assert.equal(canAccessDashboard("USER", ["comments"]), false);
  assert.equal(canAccessDashboard("USER", ["users"]), false);
  assert.equal(canAccessDashboard("AUTHOR", ["users"]), false);
  assert.equal(canAccessDashboard("ADMIN", ["users"]), true);
  assert.equal(canAccessDashboard("AUTHOR", ["categories"]), false);
  assert.equal(canAccessDashboard("ADMIN", ["bookmarks"]), true);
  assert.equal(canAccessDashboard("ADMIN", ["workspace", "authors"]), false);
  assert.equal(canAccessDashboard("UNKNOWN", []), false);
  assert.equal(canAccessDashboard("ADMIN", ["unknown"]), false);
});

test("section metadata is available only after authorization", () => {
  assert.equal(dashboardSectionMeta("ADMIN", ["comments"])?.title, "نظرها");
  assert.equal(dashboardSectionMeta("USER", ["comments"]), null);
  assert.equal(dashboardSectionMeta("ADMIN", ["users"])?.title, "کاربرها");
  assert.equal(dashboardSectionMeta("AUTHOR", ["users"]), null);
  assert.equal(dashboardSectionMeta("AUTHOR", ["bookmarks"])?.title, "بوکمارک‌های من");
  assert.equal(dashboardSectionMeta("USER", [])?.title, "پیشخوان");
  assert.equal(dashboardSectionMeta("ADMIN", ["authors", "new"])?.title, "افزودن نویسنده");
  assert.equal(dashboardSectionMeta("ADMIN", ["tags"])?.title, "برچسب‌ها");
  assert.equal(dashboardSectionMeta("USER", ["tags"]), null);
  assert.equal(dashboardSectionMeta("AUTHOR", ["authors", "new"]), null);
});

test("dashboard paths and login return links are encoded and same-origin", () => {
  assert.equal(dashboardDestination([]), "/dashboard");
  assert.equal(dashboardDestination(["posts"]), "/dashboard/posts");
  assert.equal(dashboardDestination(["a b"]), "/dashboard/a%20b");
  assert.equal(dashboardLoginHref([]), "/login?next=%2Fdashboard");
  assert.equal(
    dashboardLoginHref(["comments"]),
    "/login?next=%2Fdashboard%2Fcomments",
  );
});

test("dashboard identity derives only from the verified account user", () => {
  assert.deepEqual(
    toDashboardIdentity({
      id: "user-1",
      email: "author@example.test",
      username: "author",
      name: "نویسنده",
      avatarUrl: null,
      role: "AUTHOR",
    }),
    { name: "نویسنده", username: "author", avatarUrl: null, role: "AUTHOR" },
  );
  assert.equal(
    toDashboardIdentity({
      id: "user-2",
      email: "admin@example.test",
      username: "admin",
      name: null,
      avatarUrl: "https://res.cloudinary.com/demo/image/upload/v1/avatar.png",
      role: "ADMIN",
    }).role,
    "ADMIN",
  );
});
