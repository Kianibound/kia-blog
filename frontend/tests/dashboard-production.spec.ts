import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:4101";

async function resetFixture(request: APIRequestContext) {
  await request.post(`${fixture}/__test/auth-mode?mode=normal`);
  await request.post(`${fixture}/__test/session?mode=clear`);
  await request.post(`${fixture}/__test/inventory?mode=success`);
  await request.post(`${fixture}/__test/articles?mode=reset`);
  await request.post(`${fixture}/__test/media?mode=success`);
  await request.post(`${fixture}/__test/authors?mode=reset`);
  await request.post(`${fixture}/__test/taxonomy?mode=reset`);
  await request.post(`${fixture}/__test/comments?mode=reset`);
  await request.post(`${fixture}/__test/bookmarks?mode=reset`);
  await request.post(`${fixture}/__test/oauth?mode=reset`);
  await request.post(`${fixture}/__test/profile?mode=reset`);
}

async function login(page: Page, email: string, next = "/dashboard") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("ایمیل", { exact: true }).fill(email);
  await page.getByLabel("گذرواژه", { exact: true }).fill("Secret1!");
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
}

async function expectDashboardHome(page: Page) {
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.afterEach(async ({ request, context }) => {
  await resetFixture(request);
  await context.clearCookies();
});

test("signed-out dashboard and deep links redirect safely through login", async ({ page }) => {
  for (const [path, encoded] of [
    ["/dashboard", "%2Fdashboard"],
    ["/dashboard/comments", "%2Fdashboard%2Fcomments"],
    ["/dashboard/posts", "%2Fdashboard%2Fposts"],
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encoded}$`));
    await expect(page.getByRole("heading", { level: 1, name: "ورود", exact: true })).toBeVisible();
  }
});

test("USER sees the single-page USER dashboard and other roles' deep links land on it", async ({ page }) => {
  await login(page, "user@example.test");
  await expect(page.getByRole("heading", { level: 1, name: "داشبورد من", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "بوکمارک‌های من", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "ویرایش پروفایل و عکس", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "مقالهٔ جدید", exact: true })).toHaveCount(0);
  for (const path of ["/dashboard/posts", "/dashboard/workspace", "/dashboard/comments", "/dashboard/categories", "/dashboard/authors"]) {
    await page.goto(path);
    await expectDashboardHome(page);
  }
  await page.goto("/dashboard/nope");
  await expectDashboardHome(page);
});

test("AUTHOR sees the single-page author dashboard and other roles' deep links land on it", async ({ page }) => {
  await login(page, "author@example.test");
  await expect(page.getByRole("heading", { level: 1, name: "مقاله‌های من", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "مقالهٔ جدید", exact: true })).toBeVisible();
  for (const path of ["/dashboard/posts", "/dashboard/workspace", "/dashboard/avatar"]) {
    expect((await page.goto(path))?.status()).toBe(200);
  }
  for (const path of ["/dashboard/bookmarks", "/dashboard/my-comments", "/dashboard/comments", "/dashboard/categories", "/dashboard/authors"]) {
    await page.goto(path);
    await expectDashboardHome(page);
  }
});

test("ADMIN sees the single-page admin dashboard and is denied USER links", async ({ page }) => {
  await login(page, "admin@example.test");
  await expect(page.getByRole("heading", { level: 1, name: "داشبورد ادمین", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "همه‌ی مقاله‌ها", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "نویسنده‌ها", exact: true })).toBeVisible();
  for (const path of ["/dashboard/workspace", "/dashboard/posts", "/dashboard/comments", "/dashboard/categories", "/dashboard/tags", "/dashboard/authors", "/dashboard/users"]) {
    expect((await page.goto(path))?.status()).toBe(200);
  }
  for (const path of ["/dashboard/bookmarks", "/dashboard/my-comments"]) {
    await page.goto(path);
    await expectDashboardHome(page);
  }
});

test("temporary Nest failure keeps the user signed in and renders an unavailable state", async ({ page, request }) => {
  await login(page, "user@example.test");
  await request.post(`${fixture}/__test/auth-mode?mode=unavailable`);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("alert").getByText("دریافت اطلاعات پیشخوان ممکن نشد.", { exact: false })).toBeVisible();
  expect((await page.context().cookies()).some((cookie) => cookie.name.includes("kia_session"))).toBe(true);

  await request.post(`${fixture}/__test/auth-mode?mode=normal`);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: "داشبورد من", exact: true })).toBeVisible();
});

test("revoked and cleared sessions redirect to login and clear the cookie", async ({ page, request }) => {
  for (const mode of ["revoke", "clear"]) {
    await resetFixture(request);
    await login(page, "user@example.test");
    if (mode === "revoke") {
      await request.post(`${fixture}/__test/auth-mode?mode=revoke`);
    } else {
      await request.post(`${fixture}/__test/session?mode=clear`);
    }
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    expect((await page.context().cookies()).some((cookie) => cookie.name.includes("kia_session"))).toBe(false);
  }
});

test("an invalid session cookie is cleared and never renders protected content", async ({ page, context }) => {
  await context.addCookies([
    {
      name: "__Host-kia_session",
      value: "invalid-session-id",
      domain: "127.0.0.1",
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  expect((await context.cookies()).some((cookie) => cookie.name.includes("kia_session"))).toBe(false);
});

test("AUTHOR inventory uses the real mine endpoint, filters and pagination", async ({ page }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts");
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "مقالهٔ جدید" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ویرایش" })).toHaveCount(10);

  await page.locator('a[href="/dashboard/posts?status=DRAFT"]').click();
  await expect(page).toHaveURL(/status=DRAFT$/);
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(4);

  await page.goto("/dashboard/posts");
  await page.locator('a[href="/dashboard/posts?page=2"]').click();
  await expect(page).toHaveURL(/page=2$/);
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(2);
});

test("ADMIN inventory shows all statuses and real author summaries without mutations", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/posts");
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(5);
  await expect(page.getByText("سارا", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "مقالهٔ جدید" })).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف مقاله", exact: true })).toHaveCount(5);

  await page.getByRole("navigation", { name: "وضعیت مقاله‌ها" }).getByRole("link", { name: "پیش‌نویس", exact: true }).click();
  await expect(page).toHaveURL(/status=DRAFT$/);
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(2);
  await page.getByRole("navigation", { name: "وضعیت مقاله‌ها" }).getByRole("link", { name: "همه", exact: true }).click();
  await expect(page).toHaveURL("/dashboard/posts");
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(5);
});

test("invalid status queries are rejected instead of silently showing all posts", async ({ page }) => {
  await login(page, "author@example.test");
  for (const status of ["DEPRECATED", "deprecated", "UNKNOWN"]) {
    await page.goto(`/dashboard/posts?status=${status}`);
    await expect(page.getByText("فیلتر وضعیت انتخابی معتبر نیست.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "نمایش همهٔ مقاله‌ها" })).toBeVisible();
  }
  await page.goto("/dashboard/posts?status=DRAFT");
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(4);

  await page.context().clearCookies();
  await login(page, "admin@example.test");
  await page.goto("/dashboard/posts?status=DRAFT");
  await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(2);
  for (const status of ["DEPRECATED", "deprecated", "UNKNOWN"]) {
    await page.goto(`/dashboard/posts?status=${status}`);
    await expect(page.getByText("فیلتر وضعیت انتخابی معتبر نیست.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: /مقالهٔ آزمایشی/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "نمایش همهٔ مقاله‌ها" })).toBeVisible();
  }
});

test("AUTHOR and ADMIN denial is distinct from recoverable backend failure", async ({ page, request }) => {
  for (const [email, unavailable] of [
    ["author@example.test", "دریافت مقاله‌های شما ممکن نشد."],
    ["admin@example.test", "دریافت مقاله‌ها ممکن نشد."],
  ]) {
    await page.context().clearCookies();
    await login(page, email);
    await request.post(`${fixture}/__test/inventory?mode=forbidden`);
    await page.goto("/dashboard/posts");
    await expect(page.getByText("دسترسی به این فهرست برای نقش شما مجاز نیست.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "تلاش دوباره" })).toHaveCount(0);

    await request.post(`${fixture}/__test/inventory?mode=error`);
    await page.goto("/dashboard/posts");
    await expect(page.getByText(unavailable, { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "تلاش دوباره" })).toBeVisible();
  }
});

test("ADMIN empty, error and out-of-range pages stay recoverable", async ({ page, request }) => {
  await login(page, "admin@example.test");

  await request.post(`${fixture}/__test/inventory?mode=empty`);
  await page.goto("/dashboard/posts");
  await expect(page.locator("main").getByRole("status")).toBeVisible();

  await request.post(`${fixture}/__test/inventory?mode=error`);
  await page.goto("/dashboard/posts");
  await expect(page.locator("main").getByRole("alert")).toBeVisible();

  await request.post(`${fixture}/__test/inventory?mode=success`);
  await page.goto("/dashboard/posts?page=2");
  await expect(page.getByText("در این صفحه مقاله‌ای وجود ندارد.", { exact: false })).toBeVisible();
  await expect(page.locator('main a[href="/dashboard/posts"]')).toBeVisible();
});

test("AUTHOR creates and reloads a canonical rich article from the production editor", async ({ page }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/new");
  await expect(page.getByRole("heading", { name: "مقالهٔ جدید", exact: true })).toBeVisible();
  await expect(page.getByText("داده‌های آزمایشی", { exact: false })).toHaveCount(0);
  await expect(page.getByText("خواندن آزمایشی", { exact: false })).toHaveCount(0);

  const editor = page.getByRole("textbox", { name: "متن مقاله", exact: true });
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await page.getByLabel("عنوان مقاله", { exact: true }).fill("مقالهٔ تازه");
  await editor.fill("متن تازه");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/posts\/created-1\/edit$/);

  await page.reload();
  await expect(page.getByLabel("عنوان مقاله", { exact: true })).toHaveValue("مقالهٔ تازه");
  await expect(page.getByRole("textbox", { name: "متن مقاله", exact: true })).toContainText("متن تازه");

  await page.getByRole("button", { name: "انتشار", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "تأیید انتشار مقاله", exact: true }).click();
  await expect(page.getByText("مقاله منتشر شد.", { exact: false })).toBeVisible();
});

test("AUTHOR edits an owned article and ADMIN can open the same editor", async ({ page }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-1/edit");
  await expect(page.getByLabel("عنوان مقاله", { exact: true })).toHaveValue("مقالهٔ قابل ویرایش");
  await expect(page.getByRole("textbox", { name: "متن مقاله", exact: true })).toContainText("متن اولیه");
  await page.getByLabel("عنوان مقاله", { exact: true }).fill("عنوان ویرایش‌شده");
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();

  await page.goto("/dashboard/posts/post-2/edit");
  await expect(page.getByLabel("عنوان مقاله")).toHaveCount(0);

  await page.context().clearCookies();
  await login(page, "admin@example.test");
  await page.goto("/dashboard/posts/post-1/edit");
  await expect(page.getByLabel("عنوان مقاله", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "متن مقاله", exact: true })).toBeVisible();
  await page.goto("/dashboard/posts/post-2/edit");
  await expect(page.getByLabel("عنوان مقاله", { exact: true })).toHaveValue("مقالهٔ نویسندهٔ دیگر");
});

test("USER cannot open production article editor routes", async ({ page }) => {
  await login(page, "user@example.test");
  for (const path of ["/dashboard/posts/new", "/dashboard/posts/post-1/edit"]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.getByLabel("عنوان مقاله")).toHaveCount(0);
  }
});

test("canonical image media IDs survive edit and save without becoming src URLs", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-5/edit");
  await expect(page.getByRole("textbox", { name: "متن مقاله", exact: true })).toContainText("متن تصویر");
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();

  const write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  const image = write.body.contentDocument.content.find((node: { type?: string }) => node.type === "image");
  expect(image.attrs.mediaId).toBe("40000000-0000-4000-8000-000000000001");
  expect(image.attrs.alt).toBe("تصویر متن");
  expect(image.attrs.src).toBeUndefined();
});

test("unchanged legacy saves keep content and intentional edits convert to contentDocument", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-4/edit");
  await page.getByLabel("عنوان مقاله", { exact: true }).fill("عنوان متنی");
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();

  let write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write.body.content).toBe("متن قدیمی\nخط دوم");
  expect(write.body.contentDocument).toBeUndefined();

  const editor = page.getByRole("textbox", { name: "متن مقاله", exact: true });
  await editor.fill("متن تازه");
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();
  write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write.body.content).toBeUndefined();
  expect(write.body.contentDocument.type).toBe("doc");
});

test("published articles cannot lose their last category", async ({ page }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-7/edit");
  await page.getByRole("checkbox").first().uncheck();
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("عنوان مقاله", { exact: true })).toHaveValue("مقالهٔ منتشرشده");
});

test("unsupported image nodes block editing and preserve the source", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-6/edit");
  await expect(page.getByText("این مقاله تصویر ناسازگار دارد", { exact: false })).toBeVisible();
  await expect(page.getByLabel("عنوان مقاله")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /ذخیره/ })).toHaveCount(0);
  const write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write).toBeNull();
});

test("DEPRECATED articles can be republished when a category exists", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-3/edit");
  await expect(page.getByRole("button", { name: "انتشار", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "انتشار", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "تأیید انتشار مقاله", exact: true }).click();
  await expect(page.getByText("مقاله منتشر شد.", { exact: false })).toBeVisible();
  const write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write.body).toEqual({ status: "PUBLISHED" });
});

test("production upload inserts canonical mediaIds for body image and cover, and cover removal clears it", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-5/edit");
  await page.getByRole("button", { name: "افزودن تصویر", exact: true }).click();
  await page.getByLabel("فایل تصویر", { exact: true }).setInputFiles("public/social/linkedin.png");
  await page.getByLabel("متن جایگزین تصویر", { exact: true }).fill("تصویر تازه");
  await page.getByRole("button", { name: "درج تصویر", exact: true }).click();
  await expect(page.locator(".rich-editor img")).toHaveCount(2);
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();

  let write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  const images = write.body.contentDocument.content.filter((node: { type?: string }) => node.type === "image");
  expect(images.map((node: { attrs: { mediaId: string } }) => node.attrs.mediaId)).toContain("40000000-0000-4000-8000-000000000099");
  await page.reload();
  await expect(page.locator(".rich-editor img")).toHaveCount(2);

  await page.goto("/dashboard/posts/post-1/edit");
  await page.getByLabel("فایل تصویر جلد", { exact: true }).setInputFiles("public/social/linkedin.png");
  await page.getByLabel("متن جایگزین جلد", { exact: true }).fill("جلد تازه");
  await page.getByRole("button", { name: "انتخاب تصویر جلد", exact: true }).click();
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();
  write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write.body.coverMediaId).toBe("40000000-0000-4000-8000-000000000099");
  expect(write.body.coverAlt).toBe("جلد تازه");

  await page.getByRole("button", { name: "حذف تصویر جلد", exact: true }).click();
  await page.getByRole("button", { name: /ذخیره/ }).click();
  await expect(page.getByText("مقاله ذخیره شد.", { exact: false })).toBeVisible();
  write = await request.get(`${fixture}/__test/articles`).then((response) => response.json());
  expect(write.body.coverMediaId).toBeNull();
  expect(write.body.coverAlt).toBeUndefined();
});

test("missing server-resolved media blocks editing with a clear Persian error", async ({ page }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-8/edit");
  await expect(page.getByText("این مقاله تصویر ناسازگار دارد", { exact: false })).toBeVisible();
  await expect(page.getByLabel("عنوان مقاله")).toHaveCount(0);
  await expect(page.getByRole("img")).toHaveCount(0);
});

test("cover upload error states are specific and leak no backend details", async ({ page, request }) => {
  await login(page, "author@example.test");
  await page.goto("/dashboard/posts/post-1/edit");
  await expect(page.getByRole("textbox", { name: "متن مقاله", exact: true })).toHaveAttribute("contenteditable", "true");

  for (const [mode, message] of [
    ["too-large", "حجم تصویر باید کمتر از ۵ مگابایت باشد."],
    ["invalid", "فقط تصویر JPEG، PNG یا WebP مجاز است."],
  ]) {
    await request.post(`${fixture}/__test/media?mode=${mode}`);
    const fileInput = page.getByLabel("فایل تصویر جلد", { exact: true });
    const altInput = page.getByLabel("متن جایگزین جلد", { exact: true });
    await fileInput.setInputFiles("public/social/linkedin.png");
    await expect.poll(async () => fileInput.evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
    await altInput.fill("جلد آزمایش");
    await expect(altInput).toHaveValue("جلد آزمایش");
    await page.getByRole("button", { name: "انتخاب تصویر جلد", exact: true }).click();
    await expect(page.locator("#cover-error")).toHaveText(message);
    await request.post(`${fixture}/__test/media?mode=success`);
  }

  await request.post(`${fixture}/__test/media?mode=slow`);
  const slowFile = page.getByLabel("فایل تصویر جلد", { exact: true });
  const slowAlt = page.getByLabel("متن جایگزین جلد", { exact: true });
  await slowFile.setInputFiles("public/social/linkedin.png");
  await expect.poll(async () => slowFile.evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
  await slowAlt.fill("جلد لغوشده");
  await expect(slowAlt).toHaveValue("جلد لغوشده");
  await page.getByRole("button", { name: "انتخاب تصویر جلد", exact: true }).click();
  await expect(page.getByText("در حال بارگذاری تصویر…", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "انصراف از انتخاب جلد", exact: true }).click();
  await expect(page.locator("#cover-error")).toHaveText("");
  await request.post(`${fixture}/__test/media?mode=success`);

  await request.post(`${fixture}/__test/auth-mode?mode=revoke`);
  const authFile = page.getByLabel("فایل تصویر جلد", { exact: true });
  const authAlt = page.getByLabel("متن جایگزین جلد", { exact: true });
  await authFile.setInputFiles("public/social/linkedin.png");
  await expect.poll(async () => authFile.evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
  await authAlt.fill("جلد نشست");
  await expect(authAlt).toHaveValue("جلد نشست");
  await page.getByRole("button", { name: "انتخاب تصویر جلد", exact: true }).click();
  await expect(page.locator("#cover-error")).toHaveText("نشست شما معتبر نیست. صفحه را دوباره بارگذاری کنید.");
  await expect(page.getByText("Unauthorized", { exact: false })).toHaveCount(0);
});

test("ADMIN creates an author with the exact initial-password policy", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/authors");
  await expect(page.getByRole("heading", { level: 1, name: "نویسندگان", exact: true })).toBeVisible();
  await expect(page.getByText("nima@example.test", { exact: false })).toBeVisible();

  await page.getByRole("link", { name: "افزودن نویسنده", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/authors\/new$/);
  await page.getByLabel("نام", { exact: true }).fill("نویسندهٔ تازه");
  await page.getByLabel("ایمیل", { exact: true }).fill("new-author@example.test");
  const password = page.getByLabel("گذرواژهٔ اولیه", { exact: true });
  await password.fill("Secret1!");
  await page.getByRole("button", { name: "افزودن نویسنده", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "نویسنده ایجاد شد" })).toBeVisible();
  await expect(password).toHaveValue("");

  await page.goto("/dashboard/authors");
  await expect(page.getByText("نویسندهٔ تازه", { exact: false })).toBeVisible();
  await expect(page.getByText("new-author@example.test", { exact: false })).toBeVisible();
});

test("duplicate email and weak passwords produce specific Persian messages", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/authors/new");

  await page.getByLabel("نام", { exact: true }).fill("نویسندهٔ تکراری");
  await page.getByLabel("ایمیل", { exact: true }).fill("sara@example.test");
  await page.getByLabel("گذرواژهٔ اولیه", { exact: true }).fill("Secret1!");
  await page.getByRole("button", { name: "افزودن نویسنده", exact: true }).click();
  await expect(page.getByText("این ایمیل یا نام کاربری قبلاً استفاده شده است.", { exact: false })).toBeVisible();
  await expect(page.getByText("Account exists", { exact: false })).toHaveCount(0);

  await page.getByLabel("ایمیل", { exact: true }).fill("weak@example.test");
  await page.getByLabel("گذرواژهٔ اولیه", { exact: true }).fill("short");
  await page.getByRole("button", { name: "افزودن نویسنده", exact: true }).click();
  await expect(page.getByText("گذرواژه باید دست‌کم ۸ نویسه داشته باشد.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("ایمیل", { exact: true })).toHaveValue("weak@example.test");
});

test("ADMIN deactivates and reactivates an author without deleting the account row", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/authors");

  const row = page.getByRole("listitem").filter({ hasText: "sara@example.test" });
  await expect(row.getByText("فعال", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "غیرفعال‌سازی", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "غیرفعال‌سازی نویسنده", exact: true });
  await expect(dialog).toContainText("مقاله‌ها، دیدگاه‌ها و رسانه‌های او حفظ می‌شوند.");
  await dialog.getByRole("button", { name: "تأیید غیرفعال‌سازی", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "حساب نویسنده غیرفعال شد." })).toBeVisible();
  await expect(row.getByText("غیرفعال", { exact: true })).toBeVisible();
  // The row action stays in place and flips to reactivation.
  await expect(row.getByRole("button", { name: "غیرفعال‌سازی", exact: true })).toHaveCount(0);
  await expect(row.getByRole("button", { name: "فعال‌سازی", exact: true })).toBeVisible();
  await expect(page.getByText("sara@example.test", { exact: false })).toBeVisible();

  const disabledSeed = page.getByRole("listitem").filter({ hasText: "nima@example.test" });
  await disabledSeed.getByRole("button", { name: "فعال‌سازی", exact: true }).click();
  const activateDialog = page.getByRole("alertdialog", { name: "فعال‌سازی نویسنده", exact: true });
  await activateDialog.getByRole("button", { name: "تأیید فعال‌سازی", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "حساب نویسنده فعال شد." })).toBeVisible();
  await expect(disabledSeed.getByRole("button", { name: "غیرفعال‌سازی", exact: true })).toBeVisible();
});

test("ADMIN users tab filters by role and blocks, unblocks and deletes regular users only", async ({ page }) => {
  await login(page, "admin@example.test", "/dashboard/users");
  await expect(page.getByRole("heading", { level: 1, name: "کاربرها", exact: true })).toBeVisible();
  const reader = page.getByRole("listitem").filter({ hasText: "user@example.test" });
  await expect(reader.getByText("کاربر عادی", { exact: true })).toBeVisible();
  await expect(reader.getByText("فعال", { exact: true })).toBeVisible();
  const authorRow = page.getByRole("listitem").filter({ hasText: "sara@example.test" });
  await expect(authorRow.getByRole("button", { name: "مسدود کردن", exact: true })).toHaveCount(0);
  await expect(authorRow.getByRole("button", { name: "حذف", exact: true })).toHaveCount(0);

  await reader.getByRole("button", { name: "مسدود کردن", exact: true }).click();
  const blockDialog = page.getByRole("alertdialog", { name: "مسدود کردن کاربر", exact: true });
  await blockDialog.getByRole("button", { name: "تأیید مسدود کردن", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "حساب کاربر مسدود شد." })).toBeVisible();
  await expect(reader.getByText("مسدود", { exact: true })).toBeVisible();

  await reader.getByRole("button", { name: "رفع مسدودی", exact: true }).click();
  const unblockDialog = page.getByRole("alertdialog", { name: "رفع مسدودی کاربر", exact: true });
  await unblockDialog.getByRole("button", { name: "تأیید رفع مسدودی", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "مسدودی حساب کاربر برداشته شد." })).toBeVisible();

  await page.getByRole("link", { name: "نویسنده", exact: true }).click();
  await expect(page.getByText("user@example.test", { exact: false })).toHaveCount(0);
  await page.getByRole("link", { name: "همه", exact: true }).click();
  const readerAgain = page.getByRole("listitem").filter({ hasText: "user@example.test" });
  await readerAgain.getByRole("button", { name: "حذف", exact: true }).click();
  const deleteDialog = page.getByRole("alertdialog", { name: "حذف کاربر", exact: true });
  await expect(deleteDialog).toContainText("۲ دیدگاه");
  await deleteDialog.getByRole("button", { name: "تأیید حذف", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "حساب کاربر حذف شد." })).toBeVisible();
  await expect(page.getByText("user@example.test", { exact: false })).toHaveCount(0);
});

test("non-admin roles cannot open the ADMIN author routes", async ({ page }) => {
  await login(page, "author@example.test");
  for (const path of ["/dashboard/authors", "/dashboard/authors/new", "/dashboard/users"]) {
    await page.goto(path);
    await expectDashboardHome(page);
    await expect(page.getByRole("button", { name: "افزودن نویسنده", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("گذرواژهٔ اولیه")).toHaveCount(0);
  }
});

test("production upload errors stay in the editor and expose no backend details", async ({ page, request }) => {
  await login(page, "author@example.test");
  await request.post(`${fixture}/__test/media?mode=too-large`);
  await page.goto("/dashboard/posts/post-5/edit");
  await page.getByRole("button", { name: "افزودن تصویر", exact: true }).click();
  await page.getByLabel("فایل تصویر", { exact: true }).setInputFiles("public/social/linkedin.png");
  await page.getByLabel("متن جایگزین تصویر", { exact: true }).fill("تصویر بزرگ");
  await page.getByRole("button", { name: "درج تصویر", exact: true }).click();
  await expect(page.getByText("حجم تصویر باید کمتر از ۵ مگابایت باشد.", { exact: false })).toBeVisible();
  await expect(page.getByText("Too large", { exact: false })).toHaveCount(0);
});

test("ADMIN creates categories and tags through the real endpoints", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/categories");
  await expect(page.getByRole("navigation", { name: "مدیریت دسته‌بندی‌ها و تگ‌ها" })).toBeVisible();
  await expect(page.getByText("توسعهٔ وب", { exact: false })).toBeVisible();

  await page.getByLabel("نام دسته‌بندی", { exact: true }).fill("  DevOps  ");
  await page.getByRole("button", { name: "افزودن", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دسته‌بندی ایجاد شد." })).toBeVisible();
  await expect(page.getByText("DevOps", { exact: false }).first()).toBeVisible();

  await page.getByRole("link", { name: "تگ‌ها", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/tags$/);
  await page.getByLabel("نام تگ", { exact: true }).fill("TypeScript");
  await page.getByRole("button", { name: "افزودن", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "تگ ایجاد شد." })).toBeVisible();

  // The editor reads the same live endpoints and must see the new tags.
  await page.goto("/dashboard/posts/new");
  await expect(page.getByText("TypeScript", { exact: false }).first()).toBeVisible();
});

test("duplicate and slug-collision creates show the duplicate message", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/categories");
  // "WEB" normalizes to the existing "web" slug without matching the name.
  await page.getByLabel("نام دسته‌بندی", { exact: true }).fill("WEB");
  await page.getByRole("button", { name: "افزودن", exact: true }).click();
  await expect(page.locator("#taxonomy-duplicate")).toHaveText("این نام یا نشانی آن قبلاً ثبت شده است.");
  await expect(page.getByLabel("نام دسته‌بندی", { exact: true })).toHaveValue("WEB");
  await expect(page.getByText("Duplicate", { exact: false })).toHaveCount(0);
});

test("referenced taxonomy cannot be deleted while unused rows can", async ({ page }) => {
  await login(page, "admin@example.test");
  await page.goto("/dashboard/categories");

  const referenced = page.getByRole("listitem").filter({ hasText: "یادگیری ۲۰۲۶" });
  await referenced.getByRole("button", { name: "حذف", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "حذف دسته‌بندی", exact: true });
  await dialog.getByRole("button", { name: "تأیید حذف", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("این مورد در مقاله‌ای استفاده شده است و حذف نمی‌شود.");
  await dialog.getByRole("button", { name: "انصراف", exact: true }).click();
  await expect(referenced).toBeVisible();

  const unused = page.getByRole("listitem").filter({ hasText: "توسعهٔ وب" });
  await unused.getByRole("button", { name: "حذف", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "تأیید حذف", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دسته‌بندی حذف شد." })).toBeVisible();
  await expect(unused).toHaveCount(0);
});

test("non-admin roles cannot open taxonomy management routes", async ({ page }) => {
  await login(page, "author@example.test");
  for (const path of ["/dashboard/categories", "/dashboard/tags"]) {
    await page.goto(path);
    await expectDashboardHome(page);
    await expect(page.getByRole("button", { name: "افزودن", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("نام دسته‌بندی")).toHaveCount(0);
  }
});

test("public article shows only approved comments and asks signed-out readers to sign in", async ({ page }) => {
  await page.goto("/posts/test-post-1");
  await expect(page.getByRole("heading", { name: "نظرها", exact: false })).toBeVisible();
  await expect(page.getByText("دیدگاه تأییدشده برای همه", { exact: false })).toBeVisible();
  await expect(page.getByText("پاسخ تأییدشده", { exact: false })).toBeVisible();
  await expect(page.getByText("دیدگاه در انتظار نیما", { exact: false })).toHaveCount(0);
  await expect(page.getByText("پاسخ در انتظار", { exact: false })).toHaveCount(0);
  await expect(page.getByText("برای ثبت دیدگاه وارد حساب کاربری خود شوید.", { exact: false })).toBeVisible();
});

test("signed-in reader submits a comment that stays hidden until approval", async ({ page }) => {
  await login(page, "user@example.test", "/posts/test-post-1");
  await page.getByLabel("نظر تو", { exact: true }).fill("متن تازه برای بررسی");
  await page.getByRole("button", { name: "ثبت نظر", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دیدگاه شما ثبت شد و در انتظار تأیید است." })).toBeVisible();
  await page.reload();
  await expect(page.getByText("متن تازه برای بررسی", { exact: false })).toHaveCount(0);
});

test("USER edits an approved comment back to pending and deletes a pending one after confirmation", async ({ page }) => {
  await login(page, "user@example.test", "/dashboard/my-comments");
  const approved = page.getByRole("listitem").filter({ hasText: "دیدگاه تأییدشدهٔ من" });
  await expect(approved.getByText("تأییدشده", { exact: true })).toBeVisible();
  await approved.getByRole("button", { name: "ویرایش", exact: true }).click();
  await page.getByLabel("نظر تو", { exact: true }).fill("ویرایش‌شدهٔ من");
  await page.getByRole("button", { name: "ثبت تغییرات", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "ویرایش ثبت شد و دیدگاه در انتظار تأیید است." })).toBeVisible();
  const edited = page.getByRole("listitem").filter({ hasText: "ویرایش‌شدهٔ من" });
  await expect(edited.getByText("در انتظار تأیید", { exact: true })).toBeVisible();

  const pending = page.getByRole("listitem").filter({ hasText: "دیدگاه در انتظار من" });
  await pending.getByRole("button", { name: "حذف", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("پاسخ‌های آن نیز حذف خواهند شد");
  await page.getByRole("alertdialog").getByRole("button", { name: "تأیید حذف", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دیدگاه حذف شد." })).toBeVisible();
  await expect(page.getByText("دیدگاه در انتظار من", { exact: false })).toHaveCount(0);
});

test("ADMIN approval is version-safe: a stale 409 never approves, and reloading lets the admin decide again", async ({ page, request }) => {
  await login(page, "admin@example.test", "/dashboard/comments");
  const row = page.getByRole("listitem").filter({ hasText: "دیدگاه در انتظار نیما" });
  await expect(row.getByText("در انتظار تأیید", { exact: true })).toBeVisible();

  await request.post(`${fixture}/__test/comments?mode=bump&id=c0000000-0000-4000-8000-000000000004`);
  await row.getByRole("button", { name: "تأیید", exact: true }).click();
  await expect(row.getByRole("alert")).toContainText("تأیید انجام نشد");
  await expect(row.getByText("در انتظار تأیید", { exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "تأیید", exact: true })).toBeDisabled();

  await row.getByRole("button", { name: "بارگذاری دوباره فهرست", exact: true }).click();
  const refreshed = page.getByRole("listitem").filter({ hasText: "دیدگاه در انتظار نیما" });
  await refreshed.getByRole("button", { name: "تأیید", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دیدگاه تأیید شد." })).toBeVisible();
  await expect(refreshed.getByText("تأییدشده", { exact: true })).toBeVisible();
  // Approve stays rendered but disabled once the comment is approved.
  await expect(refreshed.getByRole("button", { name: "تأیید", exact: true })).toBeDisabled();
});

test("ADMIN replies inline and the reply is published immediately", async ({ page }) => {
  await login(page, "admin@example.test", "/dashboard/comments");
  const row = page.getByRole("listitem").filter({ hasText: "دیدگاه در انتظار نیما" });
  await row.getByRole("button", { name: "پاسخ", exact: true }).click();
  await page.getByLabel("پاسخ شما", { exact: true }).fill("پاسخ مدیر به نیما");
  await page.getByRole("button", { name: "ثبت پاسخ", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "پاسخ شما ثبت و منتشر شد." })).toBeVisible();
  const reply = page.getByRole("listitem").filter({ hasText: "پاسخ مدیر به نیما" });
  await expect(reply.getByText("پاسخ", { exact: true })).toBeVisible();
  await expect(reply.getByText("تأییدشده", { exact: true })).toBeVisible();
});

test("ADMIN deletes a comment only after confirmation", async ({ page }) => {
  await login(page, "admin@example.test", "/dashboard/comments");
  const row = page.getByRole("listitem").filter({ hasText: "دیدگاه تأییدشدهٔ من" });
  await row.getByRole("button", { name: "حذف", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("این دیدگاه و پاسخ‌های آن حذف می‌شوند");
  await page.getByRole("alertdialog").getByRole("button", { name: "تأیید حذف", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "دیدگاه حذف شد." })).toBeVisible();
  await expect(page.getByText("دیدگاه تأییدشدهٔ من", { exact: false })).toHaveCount(0);
});

test("AUTHOR cannot open admin comment moderation or the USER comments list", async ({ page }) => {
  await login(page, "author@example.test");
  for (const path of ["/dashboard/comments", "/dashboard/my-comments"]) {
    await page.goto(path);
    await expectDashboardHome(page);
  }
});

test("Google browser flow signs in server-side and lands on the dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "ورود با گوگل", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: "داشبورد من", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "مقالهٔ جدید", exact: true })).toHaveCount(0);
  const cookies = await page.context().cookies();
  const session = cookies.find((cookie) => cookie.name.includes("kia_session"));
  expect(session?.httpOnly).toBe(true);
  // Tokens never appear in the browser URL or in readable storage.
  expect(page.url()).not.toContain("access");
  expect(page.url()).not.toContain("refresh");
  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  expect([...storage.local, ...storage.session].join(" ")).not.toContain("token");
});

test("a callback without a server-side flow shows the Persian state error", async ({ page }) => {
  await page.goto(`/auth/google/callback?state=${"A".repeat(43)}&code=x`);
  await expect(page).toHaveURL(/\/login\?error=oauth&reason=state$/);
  await expect(page.getByText("پیوند ورود منقضی یا نامعتبر شده است.", { exact: false })).toBeVisible();
  expect((await page.context().cookies()).some((cookie) => cookie.name.includes("kia_session"))).toBe(false);
});

test("AUTHOR uploads and removes an avatar through the real projections", async ({ page }) => {
  await login(page, "author@example.test", "/dashboard/avatar");
  await expect(page.getByRole("img", { name: "بدون عکس پروفایل", exact: true })).toBeVisible();

  await page.getByLabel("فایل عکس پروفایل", { exact: true }).setInputFiles("public/social/linkedin.png");
  await page.getByRole("button", { name: "ذخیرهٔ عکس پروفایل", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "عکس پروفایل ذخیره شد." })).toBeVisible();
  await expect(page.getByRole("img", { name: "عکس پروفایل", exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("img", { name: "عکس پروفایل", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "حذف عکس پروفایل", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "عکس پروفایل حذف شد." })).toBeVisible();
  await expect(page.getByRole("img", { name: "بدون عکس پروفایل", exact: true })).toBeVisible();
});

test("a concurrent avatar change asks for a reload instead of claiming success", async ({ page, request }) => {
  await login(page, "author@example.test", "/dashboard/avatar");
  await page.getByLabel("فایل عکس پروفایل", { exact: true }).setInputFiles("public/social/linkedin.png");
  await page.getByRole("button", { name: "ذخیرهٔ عکس پروفایل", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "عکس پروفایل ذخیره شد." })).toBeVisible();

  await request.post(`${fixture}/__test/profile?mode=conflict`);
  await page.getByRole("button", { name: "حذف عکس پروفایل", exact: true }).click();
  const alert = page.getByRole("alert").filter({ hasText: "عکس پروفایل همزمان تغییر کرده است." });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "بارگذاری دوباره", exact: true })).toBeVisible();
  await expect(page.getByText("عکس پروفایل حذف شد.", { exact: false })).toHaveCount(0);
});

test("signed-out readers see no bookmark control on the article", async ({ page }) => {
  await page.goto("/posts/test-post-1");
  await expect(page.getByRole("article").getByRole("button", { name: "ذخیره مقاله", exact: true })).toHaveCount(0);
});

test("USER saves a published article and removes it from the saved list", async ({ page }) => {
  await login(page, "user@example.test", "/posts/test-post-1");
  const save = page.getByRole("button", { name: "ذخیره مقاله", exact: true });
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.click();
  const unsave = page.getByRole("button", { name: "حذف از ذخیره‌شده‌ها", exact: true });
  await expect(unsave).toHaveAttribute("aria-pressed", "true");

  await page.goto("/dashboard/bookmarks");
  await expect(page.getByRole("heading", { level: 2, name: "بوکمارک‌های من", exact: true })).toBeVisible();
  await expect(page.locator('a[href="/posts/test-post-1"]')).toBeVisible();

  await page.getByRole("button", { name: "حذف از ذخیره‌شده‌ها", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "مقاله از ذخیره‌شده‌ها حذف شد." })).toBeVisible();
  await expect(page.getByText("هنوز مقاله‌ای ذخیره نکرده‌اید.", { exact: false })).toBeVisible();
});
