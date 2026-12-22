import assert from "node:assert/strict";
import test from "node:test";
import {
  AuthRequestError,
  loginWithNest,
  parseAuthenticatedUser,
  registerWithNest,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  verifyEmailWithToken,
} from "../src/lib/auth/nest-auth.ts";
import {
  createAuthCsrfToken,
  loadAuthCsrfSecret,
  verifyAuthCsrfToken,
} from "../src/lib/auth/csrf-token.ts";
import {
  authFailureMessage,
  validateEmailValue,
} from "../src/lib/auth/form-state.ts";
import {
  assertTrustedMutation,
} from "../src/lib/auth/action-guard.ts";
import {
  executeForgotPassword,
  executeLogin,
  executeRegister,
  executeResendVerification,
  executeResetPassword,
  executeVerifyEmail,
} from "../src/lib/auth/action-flow.ts";
import { SessionService } from "../src/lib/session/service.ts";
import {
  clearedSessionCookieOptions,
  serializeSessionCookie,
  sessionCookieOptions,
} from "../src/lib/session/cookie.ts";
import { CsrfError } from "../src/lib/session/errors.ts";

const USER = {
  id: "user-1",
  email: "user@example.test",
  username: "user_hash",
  name: "کاربر",
  role: { name: "USER" },
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function client(fetchImpl) {
  return { apiBaseUrl: "https://api.test", fetchImpl };
}

test("login parses the server-provided identity and sends no role", async () => {
  let request;
  const result = await loginWithNest(
    { email: "user@example.test", password: "Secret1!" },
    client(async (url, init) => {
      request = { url, body: JSON.parse(init.body) };
      return jsonResponse({
        accessToken: "access-token",
        refreshToken: "refresh-token",
        user: { ...USER, role: { name: "ADMIN" } },
      });
    }),
  );

  assert.equal(String(request.url), "https://api.test/auth/login");
  assert.deepEqual(request.body, {
    email: "user@example.test",
    password: "Secret1!",
  });
  assert.equal(result.user.role, "ADMIN");
  assert.equal(result.accessToken, "access-token");
});

test("registration sends USER-only fields and rejects a non-USER response", async () => {
  let request;
  const result = await registerWithNest(
    {
      email: "new@example.test",
      password: "Secret1!",
      confirmPassword: "Secret1!",
    },
    client(async (url, init) => {
      request = { url, body: JSON.parse(init.body) };
      return jsonResponse({ message: "ok", user: USER }, 201);
    }),
  );
  assert.equal(String(request.url), "https://api.test/auth/register");
  assert.deepEqual(request.body, {
    email: "new@example.test",
    password: "Secret1!",
    confirmPassword: "Secret1!",
  });
  assert.equal("role" in request.body, false);
  assert.equal("username" in request.body, false);
  assert.equal(result.user.role, "USER");

  await assert.rejects(
    () =>
      registerWithNest(
        {
          email: "new@example.test",
          password: "Secret1!",
          confirmPassword: "Secret1!",
        },
        client(async () =>
          jsonResponse({ message: "ok", user: { ...USER, role: { name: "AUTHOR" } } }, 201),
        ),
      ),
    (error) => error instanceof AuthRequestError && error.kind === "protocol",
  );
});

test("malformed login responses never yield a usable session", async () => {
  const invalidPayloads = [
    { accessToken: "a", refreshToken: "r" },
    { accessToken: "", refreshToken: "r", user: USER },
    { accessToken: "a", refreshToken: "", user: USER },
    { accessToken: "a", refreshToken: "r", user: { ...USER, role: null } },
    { accessToken: "a", refreshToken: "r", user: { ...USER, role: { name: "SUPER" } } },
  ];
  for (const payload of invalidPayloads) {
    await assert.rejects(
      () =>
        loginWithNest(
          { email: "user@example.test", password: "Secret1!" },
          client(async () => jsonResponse(payload)),
        ),
      (error) => error instanceof AuthRequestError && error.kind === "protocol",
    );
  }
  assert.equal(parseAuthenticatedUser(null), null);
});

test("Nest failures map to safe kinds without response bodies", async () => {
  const cases = [
    [400, "validation"],
    [401, "invalid-credentials"],
    [403, "invalid-credentials"],
    [409, "duplicate-email"],
    [422, "validation"],
    [429, "rate-limit"],
    [500, "unavailable"],
    [503, "unavailable"],
    [418, "protocol"],
  ];
  for (const [status, kind] of cases) {
    await assert.rejects(
      () =>
        loginWithNest(
          { email: "user@example.test", password: "Secret1!" },
          client(async () => jsonResponse({ message: "upstream detail" }, status)),
        ),
      (error) => {
        assert.ok(error instanceof AuthRequestError);
        assert.equal(error.kind, kind);
        assert.ok(!error.message.includes("upstream detail"));
        return true;
      },
    );
  }
});

test("network and timeout failures are uncertain, never successful", async () => {
  for (const failure of [
    new TypeError("fetch failed"),
    new DOMException("timed out", "TimeoutError"),
  ]) {
    await assert.rejects(
      () =>
        loginWithNest(
          { email: "user@example.test", password: "Secret1!" },
          client(async () => {
            throw failure;
          }),
        ),
      (error) => error instanceof AuthRequestError && error.kind === "uncertain",
    );
  }
});

test("auth CSRF tokens are signed, bounded and tamper-evident", () => {
  const env = {
    SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 4).toString("base64url"),
  };
  const secret = loadAuthCsrfSecret(env);
  const token = createAuthCsrfToken(secret, 1000);
  assert.equal(verifyAuthCsrfToken(secret, token, 1000), true);
  assert.equal(verifyAuthCsrfToken(secret, token, 1000 + 30 * 60), false);
  assert.equal(verifyAuthCsrfToken(secret, token, 2000), true);
  assert.equal(verifyAuthCsrfToken(secret, `${token}x`, 1000), false);
  assert.equal(verifyAuthCsrfToken(secret, token.replace(/^v1\./, "v2."), 1000), false);
  assert.equal(verifyAuthCsrfToken(secret, null, 1000), false);
  assert.throws(() => loadAuthCsrfSecret({}));
  assert.throws(() =>
    loadAuthCsrfSecret({ SESSION_ENCRYPTION_KEY: "too-short" }),
  );
});

test("Persian validation and failure messages stay safe and specific", () => {
  assert.notEqual(validateEmailValue("bad"), "");
  assert.equal(validateEmailValue("user@example.test"), "");
  assert.match(authFailureMessage("invalid-credentials", "login"), /نادرست/);
  assert.match(authFailureMessage("duplicate-email", "register"), /وجود دارد/);
  assert.match(authFailureMessage("rate-limit", "login"), /بیش از حد/);
  assert.match(authFailureMessage("uncertain", "register"), /مشخص نیست/);
  assert.match(authFailureMessage("unavailable", "login"), /در دسترس نیست/);
});

class FakeSessionStore {
  constructor() {
    this.values = new Map();
    this.ttls = new Map();
  }
  async get(key) { return this.values.get(key) ?? null; }
  async set(key, value, ttl) { this.values.set(key, value); this.ttls.set(key, ttl); }
  async setIfAbsent(key, value, ttl) {
    if (this.values.has(key)) return false;
    this.values.set(key, value);
    this.ttls.set(key, ttl);
    return true;
  }
  async setIfPresent(key, value, ttl) {
    if (!this.values.has(key)) return false;
    this.values.set(key, value);
    this.ttls.set(key, ttl);
    return true;
  }
  async delete(key) { this.values.delete(key); this.ttls.delete(key); }
}

function sessionJwt(exp) {
  return `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
}

function sessionService(store, now = 1000) {
  return new SessionService({
    store,
    encryptionKey: Buffer.alloc(32, 3),
    apiBaseUrl: "https://api.test",
    appOrigin: "https://app.test",
    now: () => now,
    fetchImpl: async () => new Response(null, { status: 204 }),
  });
}

test("successful login creates an isolated session, secure cookie and logout cleanup", async () => {
  const now = 1000;
  const secret = loadAuthCsrfSecret({
    SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64url"),
  });
  const csrfToken = createAuthCsrfToken(secret, now);
  const store = new FakeSessionStore();
  const service = sessionService(store, now);
  let cookie;
  let loginBody;
  let createdSessionId;

  const result = await executeLogin(
    {
      email: "author@example.test",
      password: "Secret1!",
      next: "/dashboard?tab=1",
      csrfToken,
      origin: "https://app.test",
      role: "ADMIN",
    },
    {
      expectedOrigin: "https://app.test",
      csrfSecret: secret,
      now,
      loginNest: async (credentials) => {
        loginBody = credentials;
        return {
          accessToken: sessionJwt(now + 900),
          refreshToken: sessionJwt(now + 7200),
          user: { ...USER, role: "AUTHOR" },
        };
      },
      createSession: async (tokens) => {
        const created = await service.createSession(tokens);
        createdSessionId = created.sessionId;
        cookie = sessionCookieOptions(
          "__Host-kia_session",
          created.sessionId,
          created.maxAge,
          true,
        );
      },
    },
  );

  assert.equal(result.status, "success");
  assert.equal(result.user.role, "AUTHOR");
  assert.equal(result.redirectTo, "/dashboard?tab=1");
  assert.deepEqual(Object.keys(loginBody).sort(), ["email", "password"]);
  assert.equal(store.values.size, 1);
  assert.ok(serializeSessionCookie(cookie).includes("Secure"));
  assert.ok(serializeSessionCookie(cookie).includes("HttpOnly"));
  assert.ok(serializeSessionCookie(cookie).includes("SameSite=Lax"));

  assert.ok(await service.loadSession(createdSessionId));
  await service.logout(createdSessionId);
  assert.equal(store.values.size, 0);
  assert.equal(await service.loadSession(createdSessionId), null);
  const cleared = serializeSessionCookie(clearedSessionCookieOptions("__Host-kia_session", true));
  assert.match(cleared, /Max-Age=0/);
});

test("session-store failure after Nest success is uncertain, never a login failure", async () => {
  const now = 1000;
  const secret = Buffer.alloc(32, 5);
  const csrfToken = createAuthCsrfToken(secret, now);
  const result = await executeLogin(
    { email: "user@example.test", password: "Secret1!", next: "/", csrfToken, origin: "https://app.test" },
    {
      expectedOrigin: "https://app.test",
      csrfSecret: secret,
      now,
      loginNest: async () => ({
        accessToken: sessionJwt(now + 900),
        refreshToken: sessionJwt(now + 7200),
        user: USER,
      }),
      createSession: async () => {
        throw new Error("store unavailable");
      },
    },
  );
  assert.equal(result.status, "error");
  assert.match(result.message, /مشخص نیست/);
});

test("login and registration reject missing, invalid, tampered and expired CSRF/origin", async () => {
  const now = 1000;
  const secret = Buffer.alloc(32, 6);
  const token = createAuthCsrfToken(secret, now);
  assert.throws(() => assertTrustedMutation({ origin: null, expectedOrigin: "https://app.test", csrfToken: token, csrfSecret: secret, now }), CsrfError);
  assert.throws(() => assertTrustedMutation({ origin: "https://evil.test", expectedOrigin: "https://app.test", csrfToken: token, csrfSecret: secret, now }), CsrfError);
  assert.throws(() => assertTrustedMutation({ origin: "https://app.test", expectedOrigin: "https://app.test", csrfToken: null, csrfSecret: secret, now }), CsrfError);
  assert.throws(() => assertTrustedMutation({ origin: "https://app.test", expectedOrigin: "https://app.test", csrfToken: `${token}x`, csrfSecret: secret, now }), CsrfError);
  assert.throws(() => assertTrustedMutation({ origin: "https://app.test", expectedOrigin: "https://app.test", csrfToken: token, csrfSecret: secret, now: now + 30 * 60 }), CsrfError);
  assert.doesNotThrow(() => assertTrustedMutation({ origin: "https://app.test", expectedOrigin: "https://app.test", csrfToken: token, csrfSecret: secret, now }));

  const deps = {
    expectedOrigin: "https://app.test",
    csrfSecret: secret,
    now,
    loginNest: async () => ({ accessToken: sessionJwt(1), refreshToken: sessionJwt(2), user: USER }),
    createSession: async () => undefined,
  };
  for (const input of [
    { origin: null, csrfToken: token },
    { origin: "https://evil.test", csrfToken: token },
    { origin: "https://app.test", csrfToken: `${token}x` },
    { origin: "https://app.test", csrfToken: token, password: "" },
  ]) {
    const result = await executeLogin(
      { email: "user@example.test", password: "Secret1!", next: "/", ...input },
      deps,
    );
    assert.equal(result.status, "error");
  }

  const forged = await executeRegister(
    { email: "new@example.test", password: "Secret1!", confirmPassword: "Secret1!", csrfToken: token, origin: "https://app.test", role: "ADMIN" },
    {
      expectedOrigin: "https://app.test",
      csrfSecret: secret,
      now,
      registerNest: async () => ({ user: { ...USER, role: { name: "AUTHOR" } } }),
    },
  );
  assert.equal(forged.status, "error");
  assert.match(forged.message, /نامعتبر/);
});

import { oauthReturnPath, postLogoutPath } from "../src/lib/auth/redirects.ts";
import {
  decodeViewerHint,
  encodeViewerHint,
  hintForUser,
} from "../src/lib/viewer-hint.ts";

test("logout stays on the current page; only auth-only pages go home", () => {
  assert.equal(postLogoutPath("/"), "/?loggedOut=1");
  assert.equal(
    postLogoutPath("/posts/some-article"),
    "/posts/some-article?loggedOut=1",
  );
  assert.equal(postLogoutPath("/search?q=react"), "/search?q=react&loggedOut=1");
  assert.equal(postLogoutPath("/dashboard"), "/?loggedOut=1");
  assert.equal(postLogoutPath("/dashboard/posts/new"), "/?loggedOut=1");
  assert.equal(postLogoutPath("/login"), "/?loggedOut=1");
  assert.equal(postLogoutPath(undefined), "/?loggedOut=1");
  // A tampered returnTo can never become an open redirect.
  assert.equal(postLogoutPath("//evil.test/x"), "/?loggedOut=1");
  assert.equal(postLogoutPath("https://evil.test"), "/?loggedOut=1");
  // Stale markers are replaced, and failure stays put with its marker.
  assert.equal(postLogoutPath("/?loggedIn=1&role=USER"), "/?loggedOut=1");
  assert.equal(postLogoutPath("/", true), "/?logout=error");
  assert.equal(
    postLogoutPath("/dashboard", true),
    "/?logout=error",
  );
});

import {
  validatePasswordStrength,
  validateRegistrationPasswords,
} from "../src/lib/registration-validation.ts";

test("password policy: ? and @ count as symbols and a fixed password validates clean", () => {
  // The live-clearing forms re-run this exact check on each keystroke
  // once an error is shown, so satisfying the last rule must return
  // "" immediately — for every symbol, not only !.
  for (const symbol of ["?", "@", "!", "#", "$", "%", "&", "*", ".", "-"]) {
    assert.equal(validatePasswordStrength(`Abcdef1${symbol}`), "", symbol);
    assert.deepEqual(
      validateRegistrationPasswords(`Abcdef1${symbol}`, `Abcdef1${symbol}`),
      { password: "", confirmPassword: "" },
      symbol,
    );
  }
  // Weak -> fixed sequence: each step's error is the current one,
  // and the final step clears completely.
  assert.notEqual(validatePasswordStrength("Abcdef1"), "");
  assert.equal(validatePasswordStrength("Abcdef1?"), "");
  assert.notEqual(
    validateRegistrationPasswords("Abcdef1?", "Abcdef1@").confirmPassword,
    "",
  );
  assert.equal(
    validateRegistrationPasswords("Abcdef1?", "Abcdef1?").confirmPassword,
    "",
  );
});

test("explicit OAuth return target is kept, including home", () => {
  // Bookmark modal on home: "/" must survive or the callback falls
  // back to the dashboard.
  assert.equal(oauthReturnPath("/"), "/");
  assert.equal(oauthReturnPath("/posts/some-article"), "/posts/some-article");
  assert.equal(oauthReturnPath("/search?q=react"), "/search?q=react");
  // Plain login (no target) keeps the callback's dashboard default.
  assert.equal(oauthReturnPath(null), null);
  assert.equal(oauthReturnPath(undefined), null);
  assert.equal(oauthReturnPath(""), null);
  assert.equal(oauthReturnPath("//evil.test"), "/");
});

test("viewer hint carries only the display shell, never identity", () => {
  const hint = hintForUser({
    id: "user-1",
    email: "user@example.test",
    username: "user_hash",
    name: "احسان",
    avatarUrl: "https://cdn.example.test/a.png",
    role: "AUTHOR",
  });
  assert.deepEqual(hint, {
    auth: true,
    canWrite: true,
    avatarUrl: "https://cdn.example.test/a.png",
    initial: "ا",
  });
  const decoded = decodeViewerHint(encodeViewerHint(hint));
  assert.deepEqual(decoded, hint);
  const encoded = encodeViewerHint(hint);
  assert.ok(!encoded.includes("example.test"));
  assert.ok(!encoded.includes("AUTHOR"));
});

import { retryUnavailable } from "../src/lib/auth/retry.ts";

test("account lookup retries transient unavailable, never terminal states", async () => {
  const noSleep = async () => {};
  // Cold backend: first hop unavailable, second lands the account.
  let calls = 0;
  const recovered = await retryUnavailable(async () => {
    calls += 1;
    return calls < 2
      ? { status: "unavailable" }
      : { status: "authenticated" };
  }, [0, 0], noSleep);
  assert.equal(recovered.status, "authenticated");
  assert.equal(calls, 2);
  // Terminal unauthenticated / guest is never retried.
  calls = 0;
  const terminal = await retryUnavailable(async () => {
    calls += 1;
    return { status: "unauthenticated" };
  }, [0, 0], noSleep);
  assert.equal(terminal.status, "unauthenticated");
  assert.equal(calls, 1);
  // Genuinely down backend fails closed after the bounded attempts.
  calls = 0;
  const down = await retryUnavailable(async () => {
    calls += 1;
    return { status: "unavailable" };
  }, [0, 0], noSleep);
  assert.equal(down.status, "unavailable");
  assert.equal(calls, 3);
});


test("recovery client posts tokens in the body to the auth endpoints", async () => {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), body: JSON.parse(init.body) });
    return jsonResponse({ message: "ok" });
  };
  const token = "a".repeat(64);
  await requestPasswordReset("user@example.test", client(fetchImpl));
  await resendVerificationEmail("user@example.test", client(fetchImpl));
  await verifyEmailWithToken(token, client(fetchImpl));
  await resetPasswordWithToken(token, "Secret1!", client(fetchImpl));
  assert.deepEqual(requests, [
    { url: "https://api.test/auth/forgot-password", body: { email: "user@example.test" } },
    { url: "https://api.test/auth/resend-verification", body: { email: "user@example.test" } },
    { url: "https://api.test/auth/verify-email", body: { token } },
    { url: "https://api.test/auth/reset-password", body: { token, newPassword: "Secret1!" } },
  ]);
});

test("forgot/resend success wording never reveals whether the account exists", async () => {
  const now = 1000;
  const secret = Buffer.alloc(32, 7);
  const csrfToken = createAuthCsrfToken(secret, now);
  const deps = { expectedOrigin: "https://app.test", csrfSecret: secret, now };
  const forgot = await executeForgotPassword(
    { email: "ghost@example.test", csrfToken, origin: "https://app.test" },
    { ...deps, requestReset: async () => undefined },
  );
  assert.equal(forgot.status, "success");
  assert.match(forgot.message, /اگه حسابی/);
  const resend = await executeResendVerification(
    { email: "ghost@example.test", csrfToken, origin: "https://app.test" },
    { ...deps, resendVerification: async () => undefined },
  );
  assert.equal(resend.status, "success");
  assert.match(resend.message, /اگه حسابی/);
});

test("recovery flows reject bad origin/CSRF and malformed tokens before Nest", async () => {
  const now = 1000;
  const secret = Buffer.alloc(32, 8);
  const csrfToken = createAuthCsrfToken(secret, now);
  const deps = { expectedOrigin: "https://app.test", csrfSecret: secret, now };
  let called = 0;
  const count = async () => { called += 1; };

  const badOrigin = await executeForgotPassword(
    { email: "user@example.test", csrfToken, origin: "https://evil.test" },
    { ...deps, requestReset: count },
  );
  assert.equal(badOrigin.status, "error");

  const badToken = await executeVerifyEmail(
    { token: "not-a-token", csrfToken, origin: "https://app.test" },
    { ...deps, verifyEmail: count },
  );
  assert.equal(badToken.status, "error");
  assert.match(badToken.message, /معتبر نیست/);

  const weak = await executeResetPassword(
    {
      token: "b".repeat(64),
      password: "weak",
      confirmPassword: "weak",
      csrfToken,
      origin: "https://app.test",
    },
    { ...deps, resetPassword: count },
  );
  assert.equal(weak.status, "error");
  assert.equal(weak.field, "password");
  assert.equal(called, 0);
});

test("reset success reports sessions closed; invalid token stays generic", async () => {
  const now = 1000;
  const secret = Buffer.alloc(32, 9);
  const csrfToken = createAuthCsrfToken(secret, now);
  const deps = { expectedOrigin: "https://app.test", csrfSecret: secret, now };
  const input = {
    token: "c".repeat(64),
    password: "Secret1!",
    confirmPassword: "Secret1!",
    csrfToken,
    origin: "https://app.test",
  };
  const ok = await executeResetPassword(input, {
    ...deps,
    resetPassword: async () => undefined,
  });
  assert.equal(ok.status, "success");
  assert.match(ok.message, /نشست‌های قبلی بسته شدن/);

  const invalid = await executeResetPassword(input, {
    ...deps,
    resetPassword: async () => {
      throw new AuthRequestError("invalid-credentials");
    },
  });
  assert.equal(invalid.status, "error");
  assert.match(invalid.message, /معتبر نیست یا منقضی شده/);
});

test("admin portal login uses the dedicated endpoint and secret header", async () => {
  let request;
  const result = await loginWithNest(
    { email: "admin@example.test", password: "Secret1!" },
    {
      ...client(async (url, init) => {
        request = { url: String(url), headers: init.headers };
        return jsonResponse({
          accessToken: "access-token",
          refreshToken: "refresh-token",
          user: { ...USER, role: { name: "ADMIN" } },
        });
      }),
      adminPortalSecret: "portal-secret",
    },
  );
  assert.equal(request.url, "https://api.test/auth/admin-login");
  assert.equal(request.headers["x-admin-portal-secret"], "portal-secret");
  assert.equal(result.user.role, "ADMIN");
});

test("correct admin password on public login maps to the portal message", async () => {
  await assert.rejects(
    loginWithNest(
      { email: "admin@example.test", password: "Secret1!" },
      client(async () =>
        jsonResponse(
          { code: "ADMIN_PORTAL_REQUIRED", message: "use admin page" },
          403,
        ),
      ),
    ),
    (error) =>
      error instanceof AuthRequestError &&
      error.kind === "admin-portal-required",
  );
  assert.match(
    authFailureMessage("admin-portal-required", "login"),
    /صفحه‌ی اختصاصی ورود ادمین/,
  );
});
