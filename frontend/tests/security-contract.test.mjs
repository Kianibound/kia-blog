import assert from "node:assert/strict";
import test from "node:test";
import { assertSameOrigin } from "../src/lib/session/csrf.ts";
import { CsrfError } from "../src/lib/session/errors.ts";
import { loadCookiePolicy } from "../src/lib/session/config.ts";
import { sessionCookieOptions } from "../src/lib/session/cookie.ts";
import { SessionService } from "../src/lib/session/service.ts";
import { decryptSession } from "../src/lib/session/crypto.ts";
import {
  buildBackendProxyHeaders,
  clientIpFromHeaders,
} from "../src/lib/proxy-headers.ts";
import { validateContactInput } from "../src/lib/contact-contract.ts";

const APP_ORIGIN = "https://kia-blog-chi.vercel.app";

test("assertSameOrigin rejects foreign, missing and lookalike origins", () => {
  assert.doesNotThrow(() => assertSameOrigin(APP_ORIGIN, APP_ORIGIN));
  for (const bad of [
    null,
    undefined,
    "",
    "https://evil.example",
    "https://kia-blog-chi.vercel.app.evil.example",
    "http://kia-blog-chi.vercel.app",
    `${APP_ORIGIN}/`,
    "null",
  ]) {
    assert.throws(() => assertSameOrigin(bad, APP_ORIGIN), CsrfError, String(bad));
  }
});

test("proxy headers forward first x-forwarded-for hop and secret only when set", () => {
  const get = (map) => (name) => map[name] ?? null;
  assert.equal(
    clientIpFromHeaders(get({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })),
    "203.0.113.7",
  );
  assert.equal(
    clientIpFromHeaders(get({ "x-real-ip": "2001:db8::1" })),
    "2001:db8::1",
  );
  // Garbage is never forwarded verbatim.
  assert.equal(
    clientIpFromHeaders(
      get({ "x-forwarded-for": "not-an-ip\r\nx-injected: 1" }),
    ),
    null,
  );
  assert.equal(clientIpFromHeaders(get({ "x-forwarded-for": "999.1.1.1" })), null);

  const withSecret = buildBackendProxyHeaders(
    get({ "x-forwarded-for": "203.0.113.7" }),
    { PROXY_SHARED_SECRET: "s3cret" },
  );
  assert.deepEqual(withSecret, {
    "x-client-ip": "203.0.113.7",
    "x-proxy-secret": "s3cret",
  });
  const withoutSecret = buildBackendProxyHeaders(
    get({ "x-forwarded-for": "203.0.113.7" }),
    {},
  );
  assert.deepEqual(withoutSecret, { "x-client-ip": "203.0.113.7" });
});

test("contact validation enforces caps and rejects CRLF/header injection", () => {
  const valid = {
    name: "احسان",
    email: "User@Example.com",
    message: "سلام، این یک پیام آزمایشی است.\nخط دوم",
  };
  assert.deepEqual(validateContactInput(valid), {
    name: "احسان",
    email: "user@example.com",
    message: valid.message,
  });
  for (const bad of [
    { ...valid, name: "a\r\nBcc: victim@example.com" },
    { ...valid, email: "a@example.com\r\nBcc: victim@example.com" },
    { ...valid, name: "x".repeat(101) },
    { ...valid, name: "x" },
    { ...valid, email: `${"a".repeat(245)}@example.com` },
    { ...valid, email: "not-an-email" },
    { ...valid, message: "short" },
    { ...valid, message: "x".repeat(5001) },
    { ...valid, message: "hello\u0000world, this is long enough" },
    { name: 42, email: valid.email, message: valid.message },
    null,
    "nope",
  ]) {
    assert.equal(validateContactInput(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
});

test("session cookie is __Host- in production, plain in dev, always hardened", () => {
  assert.deepEqual(loadCookiePolicy({ NODE_ENV: "production" }), {
    secureCookies: true,
    cookieName: "__Host-kia_session",
  });
  assert.deepEqual(loadCookiePolicy({ NODE_ENV: "development" }), {
    secureCookies: false,
    cookieName: "kia_session",
  });
  const options = sessionCookieOptions(
    "__Host-kia_session",
    "a".repeat(43),
    3600,
    true,
  );
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(options.path, "/");
  assert.equal("domain" in options, false);
});

const KEY = Buffer.alloc(32, 7);
const NOW = 1_700_000_000;
const jwt = (exp) =>
  `header.${Buffer.from(JSON.stringify({ exp }), "utf8").toString("base64url")}.signature`;

class FakeStore {
  constructor() {
    this.values = new Map();
  }
  async get(key) {
    return this.values.get(key) ?? null;
  }
  async set(key, value) {
    this.values.set(key, value);
  }
  async setIfAbsent(key, value) {
    if (this.values.has(key)) return false;
    this.values.set(key, value);
    return true;
  }
  async setIfPresent(key, value) {
    if (!this.values.has(key)) return false;
    this.values.set(key, value);
    return true;
  }
  async delete(key) {
    this.values.delete(key);
  }
}

test("refresh stores the rotated refresh token and never replays the old one", async () => {
  const store = new FakeStore();
  const refreshBodies = [];
  const rotated = jwt(NOW + 14 * 24 * 3600);
  const service = new SessionService({
    store,
    encryptionKey: KEY,
    apiBaseUrl: "https://api.example",
    appOrigin: APP_ORIGIN,
    now: () => NOW,
    proxyHeaders: async () => ({
      "x-client-ip": "203.0.113.7",
      "x-proxy-secret": "s3cret",
    }),
    fetchImpl: async (input, init) => {
      assert.match(String(input), /\/auth\/refresh$/);
      assert.equal(init.headers["x-client-ip"], "203.0.113.7");
      assert.equal(init.headers["x-proxy-secret"], "s3cret");
      refreshBodies.push(JSON.parse(init.body).refreshToken);
      return Response.json({
        accessToken: jwt(NOW + 900),
        refreshToken: rotated,
      });
    },
  });
  const { sessionId } = await service.createSession({
    accessToken: jwt(NOW + 10), // inside the refresh skew window
    refreshToken: jwt(NOW + 7200),
  });

  const access = await service.getAccessToken(sessionId);
  assert.equal(access, jwt(NOW + 900));
  assert.equal(refreshBodies.length, 1);

  // Stored record carries the rotated token + its expiry.
  const [stored] = [...store.values.values()];
  const record = decryptSession(stored, KEY);
  assert.equal(record.refreshToken, rotated);
  assert.equal(record.refreshExpiresAt, NOW + 14 * 24 * 3600);

  // Same-request follow-up sees the refreshed record: no second refresh,
  // so the rotated-out token is never presented again.
  assert.equal(await service.getAccessToken(sessionId), jwt(NOW + 900));
  assert.equal(refreshBodies.length, 1);
});

test("refresh without a rotated token keeps the existing refresh token", async () => {
  const store = new FakeStore();
  const original = jwt(NOW + 7200);
  const service = new SessionService({
    store,
    encryptionKey: KEY,
    apiBaseUrl: "https://api.example",
    appOrigin: APP_ORIGIN,
    now: () => NOW,
    fetchImpl: async () => Response.json({ accessToken: jwt(NOW + 900) }),
  });
  const { sessionId } = await service.createSession({
    accessToken: jwt(NOW + 10),
    refreshToken: original,
  });
  await service.getAccessToken(sessionId);
  const [stored] = [...store.values.values()];
  const record = decryptSession(stored, KEY);
  assert.equal(record.refreshToken, original);
  assert.equal(record.refreshExpiresAt, NOW + 7200);
});

test("next.config ships security headers, no-store auth surfaces, Cloudinary-only images", async () => {
  process.env.NODE_ENV = "production";
  const { default: config } = await import("../next.config.ts");
  assert.equal(config.poweredByHeader, false);
  assert.deepEqual(config.images.remotePatterns, [
    { protocol: "https", hostname: "res.cloudinary.com" },
  ]);

  const rules = await config.headers();
  const all = rules.find((rule) => rule.source === "/:path*");
  const byKey = Object.fromEntries(all.headers.map((h) => [h.key, h.value]));
  const csp = byKey["Content-Security-Policy"];
  for (const directive of [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ])
    assert.ok(csp.includes(directive), directive);
  assert.ok(!csp.includes("unsafe-eval"), "no unsafe-eval in production");
  assert.match(byKey["Strict-Transport-Security"], /max-age=\d+/);
  assert.equal(byKey["X-Content-Type-Options"], "nosniff");
  assert.equal(byKey["X-Frame-Options"], "DENY");
  assert.equal(byKey["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(byKey["Permissions-Policy"], /camera=\(\)/);
  assert.match(byKey["Permissions-Policy"], /microphone=\(\)/);
  assert.match(byKey["Permissions-Policy"], /geolocation=\(\)/);

  for (const source of ["/dashboard/:path*", "/login", "/register"]) {
    const rule = rules.find((r) => r.source === source);
    assert.ok(rule, source);
    assert.equal(
      rule.headers.find((h) => h.key === "Cache-Control")?.value,
      "private, no-store",
    );
  }
});
