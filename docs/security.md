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
- **A05 Security Misconfiguration — fixed.** Swagger (`/api`, asset redirects, OpenAPI document) is mounted by `setupSwaggerForEnvironment` only when `NODE_ENV !== "production"` (`swagger.ts` + `main.ts`); Helmet, the env-driven CORS allowlist and production-gated debug URLs are unchanged. **Deploy check:** Faable must actually run with `NODE_ENV=production`, otherwise `/api` stays public.
- **A06 Vulnerable Components — fixed, 3 accepted.** Backend production audit went from 12 (2 critical, 9 high, 1 moderate) to 3 high, all the Prisma CLI chain (`effect` ReDoS via `@prisma/config` via `prisma`) — not reachable from request handling, and the only fix downgrades Prisma to 6.12 (breaking, rejected). Frontend went from 1 moderate (`next@16.4.2`) to 0 after upgrading to `next@16.5.0` and clearing the dev tooling chain.
- **A07 Identification and Authentication Failures — fixed, rotation accepted.** Reset-password now reuses the register policy exactly (8+ printable ASCII, letter + digit + symbol, no whitespace) in `reset-password.dto.ts`. Refresh rotation was evaluated and **not implemented**: tokens never reach the browser (the Next server proxies them and keeps them encrypted in Redis), refresh tokens are argon2-hashed and revocable, and access tokens re-check the live `sid`/role in the DB. Rotation adds replay detection for a server-to-server flow at the cost of token-store rewrites and serverless race/lockout risk. **Revisit if** tokens are ever exposed client-side or replay is observed.
- **A08 Software and Data Integrity Failures — accepted.** Uploads are bounded by byte-detected MIME (jpeg/png/webp), 5 MiB, and authentication; 1600px is enforced at Cloudinary delivery, not on the stored original. Server-side dimensions would add a decoder or eager-transform cost for a storage-only concern. **Revisit if** storage cost or oversized-original abuse appears.
- **A09 Security Logging and Monitoring Failures — fixed.** Console `Logger` records now cover failed logins, failed refreshes, Google/GitHub OAuth failures, admin author create/deactivate/role change, and comment approve/delete, carrying only action/actor/target ids (never emails, passwords, tokens or comment text). Logs surface in Faable's console output; there is no persisted audit table in this ticket.
- **A10 Server-Side Request Forgery — ok.** Server fetches only fixed Google/GitHub/Cloudinary/Resend hosts (`redirect: 'error'`, timeouts), plus the env-configured Google Apps Script contact relay (HTTPS POST, 15s timeout, shared-secret check in the script); the frontend validates `API_BASE_URL` to a bare origin and only appends user data to fixed paths/params. No change.
- **Frontend — ok.** No `NEXT_PUBLIC_*` secrets today (the contact Apps Script URL and shared secret stay in backend env only); the session is an httpOnly `__Host-` cookie; localStorage holds only the theme; mutations require Origin + HMAC-signed CSRF; TipTap documents render as React elements, never raw HTML. No change.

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
curl -sI https://kia-blog-2d2of.faable.link/health   # HSTS, X-Content-Type-Options, X-Frame-Options, CSP
curl -s -o /dev/null -w "%{http_code}\n" https://kia-blog-2d2of.faable.link/api   # expect 404
curl -sI https://kia-blog-chi.vercel.app/           # frontend headers
```

Audit rerun:

```bash
cd backend && npm audit --omit=dev
cd frontend && npm audit --omit=dev
```
