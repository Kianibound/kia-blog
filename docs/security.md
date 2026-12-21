# Security review — OWASP Top 10 (2021)

- **Audit date:** 2026-12-07
- **Base commit:** `bf6e3e3`
- **Scope:** NestJS backend (Faable) + Next.js frontend (Vercel), plus their production dependency trees.
- **Method:** read-only code review against the OWASP Top 10 (2021), spot-checked against the running app; gaps fixed in this ticket; `npm audit --omit=dev` before/after for the dependency items. No WAF, pen-testing service or 2FA — out of scope.

## Findings and fixes

- **A01 Broken Access Control — ok.** Per-route `JwtAuthGuard` + `RolesGuard` re-check the live session, role and disabled flag in the DB; ownership is asserted in services (`post-access.policy.ts`, comments service), so non-owners get 403. Public reads/feeds are intentional. No change.
- **A02 Cryptographic Failures — ok.** Argon2 (stronger than bcrypt) for passwords, reset and author creation; refresh tokens stored argon2-hashed; JWT secrets come from env only; no password/token ever logged; auth responses are `private, no-store`. No change.
- **A03 Injection — ok.** Prisma-only access; the sole raw statement is `SELECT 1` in the health check; global `ValidationPipe` with whitelist/forbidNonWhitelisted and DTOs on every body. No change.
- **A04 Insecure Design — fixed.** Comment create and reply now carry `@Throttle 10/min` (`comments.controller.ts`) on top of the global 100/min; login (10/min), register (5/min), forgot (3/min), reset (5/min) and OAuth (10/min) were already limited. Contact (`POST /contact`) carries `@Throttle 5/hour`, DTO validation (name 2–100, email, message 10–5000), and sends through the backend Apps Script mail relay; admin-delivery failure returns a generic 500 and the thank-you email is best-effort.
- **A05 Security Misconfiguration — fixed, hardened 2026-12-21.** Swagger (`/api`, asset redirects, OpenAPI document) is fail-closed: `setupSwaggerIfEnabled` mounts it only when `ENABLE_SWAGGER` is exactly `"true"`, regardless of `NODE_ENV` (`swagger.ts` + `main.ts`), so a missing/mis-set `NODE_ENV` can no longer expose `/api`. See "Core hardening round" below for CORS, health, throttling, CSP and error-handling changes from the same round.
- **A06 Vulnerable Components — fixed, 3 accepted.** Backend production audit went from 12 (2 critical, 9 high, 1 moderate) to 3 high, all the Prisma CLI chain (`effect` ReDoS via `@prisma/config` via `prisma`) — not reachable from request handling, and the only fix downgrades Prisma to 6.12 (breaking, rejected). Frontend went from 1 moderate (`next@16.4.2`) to 0 after upgrading to `next@16.5.0` and clearing the dev tooling chain.
- **A07 Identification and Authentication Failures — fixed, rotation accepted.** Reset-password now reuses the register policy exactly (8+ printable ASCII, letter + digit + symbol, no whitespace) in `reset-password.dto.ts`. Refresh rotation was evaluated and **not implemented**: tokens never reach the browser (the Next server proxies them and keeps them encrypted in Redis), refresh tokens are argon2-hashed and revocable, and access tokens re-check the live `sid`/role in the DB. Rotation adds replay detection for a server-to-server flow at the cost of token-store rewrites and serverless race/lockout risk. **Revisit if** tokens are ever exposed client-side or replay is observed.
- **A08 Software and Data Integrity Failures — accepted.** Uploads are bounded by byte-detected MIME (jpeg/png/webp), 5 MiB, and authentication; 1600px is enforced at Cloudinary delivery, not on the stored original. Server-side dimensions would add a decoder or eager-transform cost for a storage-only concern. **Revisit if** storage cost or oversized-original abuse appears.
- **A09 Security Logging and Monitoring Failures — fixed.** Console `Logger` records now cover failed logins, failed refreshes, Google/GitHub OAuth failures, admin author create/deactivate/role change, and comment approve/delete, carrying only action/actor/target ids (never emails, passwords, tokens or comment text). Logs surface in Faable's console output; there is no persisted audit table in this ticket.
- **A10 Server-Side Request Forgery — ok.** Server fetches only fixed Google/GitHub/Cloudinary/Resend hosts (`redirect: 'error'`, timeouts), plus the env-configured Google Apps Script contact relay (HTTPS POST, 15s timeout, shared-secret check in the script); the frontend validates `API_BASE_URL` to a bare origin and only appends user data to fixed paths/params. No change.
- **Frontend — ok.** No `NEXT_PUBLIC_*` secrets today (the contact Apps Script URL and shared secret stay in backend env only); the session is an httpOnly `__Host-` cookie; localStorage holds only the theme; mutations require Origin + HMAC-signed CSRF; TipTap documents render as React elements, never raw HTML. No change.

## Core hardening round (2026-12-21, P0)

Backend core only; verify on the live deployment after push (commands below).

- **Swagger fail-closed.** Mounts only with `ENABLE_SWAGGER=true` exactly; `NODE_ENV` no longer gates it. Production leaves it unset/false.
- **CORS fail-closed.** The browser never calls the API directly (Next.js server-to-server), so unset/empty `CORS_ORIGINS` allows no browser origin (`origin: false`, no `Access-Control-Allow-Origin`). If set, exact allowlist only, `credentials: false` (Bearer only), methods `GET/POST/PATCH/DELETE/OPTIONS`, headers `Authorization`/`Content-Type`, `maxAge` 600. `*` is dropped, never honored.
- **Health endpoints.** `GET /health` is public and minimal: `{ "status": "ok" }` (timestamp removed; no frontend consumer parsed it). `GET /health/db` runs a real query, so it requires header `x-health-secret` matching `HEALTH_CHECK_SECRET` (timing-safe, fail-closed when unset → generic 401). `keep-neon-warm.mjs` sends it from its own env, refuses to run without it, and never logs it; any cron pinging `/health/db` must send the same header.
- **Shared-IP throttling.** All browser traffic arrives via the frontend server, so per-IP limits would otherwise bucket everyone together. The frontend server forwards `x-client-ip` plus `x-proxy-secret`; the backend (`ProxyAwareThrottlerGuard`) trusts the forwarded IP only when the secret matches `PROXY_SHARED_SECRET` (timing-safe, fail-closed when unset) and the value is a valid IP. `trust proxy` stays off and `x-forwarded-for` is never read, so direct callers cannot spoof their bucket.
- **Catch-all exception filter.** `AllExceptionsFilter` passes `HttpException`s through, maps untranslated Prisma `P2002` to the existing generic 409, and turns everything else into a generic 500 `{ statusCode, message: "Internal server error", requestId }` with an `X-Request-Id` header. Stacks/Prisma codes/internal messages are logged server-side only.
- **Headers.** Helmet CSP is `default-src 'none'` (deny-all) for the JSON API; the relaxed Swagger CSP applies only while Swagger is enabled. `x-powered-by` is disabled.

**Deploy checklist (env names only):** set `HEALTH_CHECK_SECRET` on the backend and in the keep-alive/cron environment; set the same `PROXY_SHARED_SECRET` value on backend and frontend server; leave `ENABLE_SWAGGER` unset/false and `CORS_ORIGINS` unset in production.

## Dependency audit

| Tree | Before | After | Remaining |
| --- | --- | --- | --- |
| Backend (production) | 12: 2 critical, 9 high, 1 moderate | 3 high | Prisma CLI chain (`effect`/`@prisma/config`/`prisma`) — CLI/config only, fix needs breaking Prisma 6.12 downgrade |
| Backend (including dev) | — | 30: 3 low, 20 moderate, 7 high, 0 critical | Includes the 3 production Prisma-CLI advisories above; the rest is dev tooling (jest/ts-jest, @nestjs/cli, repomix, tar, tmp, undici via @nestjs/mau) |
| Frontend (all) | 1 moderate | 0 | — |

## Verification

Rate limits (expect `429` on the last call of each loop):

```bash
# login: 10/min
for i in $(seq 1 11); do curl -s -o /dev/null -w "%{http_code} " \
  -X POST https://kia-blog-2d2of.faable.link/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"nobody@example.com","password":"WrongPassword1!"}'; done

# register: 5/min
for i in $(seq 1 6); do curl -s -o /dev/null -w "%{http_code} " \
  -X POST https://kia-blog-2d2of.faable.link/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"nobody@example.com","password":"CorrectPassword123!"}'; done
# comment create/reply need a Bearer token; same loop against
# POST /posts/<id>/comments and POST /comments/<id>/replies (10/min)
```

Headers and docs gate (after deploy):

```bash
curl -sI https://kia-blog-2d2of.faable.link/health   # HSTS, X-Content-Type-Options, X-Frame-Options, CSP default-src 'none', no X-Powered-By
curl -s https://kia-blog-2d2of.faable.link/health    # expect {"status":"ok"} only
curl -s -o /dev/null -w "%{http_code}\n" https://kia-blog-2d2of.faable.link/health/db   # expect 401 (no secret)
curl -s -H "x-health-secret: $HEALTH_CHECK_SECRET" https://kia-blog-2d2of.faable.link/health/db   # expect {"status":"ok"}
curl -s -o /dev/null -w "%{http_code}\n" https://kia-blog-2d2of.faable.link/api   # expect 404
curl -sI -H "Origin: https://evil.example" https://kia-blog-2d2of.faable.link/health   # expect no Access-Control-Allow-Origin
curl -sI https://kia-blog-chi.vercel.app/           # frontend headers
```

Audit rerun:

```bash
cd backend && npm audit --omit=dev
cd frontend && npm audit --omit=dev
```
