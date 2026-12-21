import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/**
 * Shared fail-closed helpers for the core HTTP security surface.
 *
 * Environment contract (names only; values live in deployment env, never in
 * code or logs):
 * - `CORS_ORIGINS`: optional comma-separated exact browser origins. Unset or
 *   empty means no browser origin is allowed. The browser never calls this
 *   API directly (the Next.js server does, server-to-server), so production
 *   should leave it unset.
 * - `HEALTH_CHECK_SECRET`: shared secret required by `GET /health/db` via the
 *   `x-health-secret` header (keep-alive script / cron send the same value).
 * - `PROXY_SHARED_SECRET`: shared secret the frontend server sends as
 *   `x-proxy-secret` together with `x-client-ip`; only then is the forwarded
 *   client IP trusted for throttling.
 */

export type HeaderValue = string | string[] | undefined;

export interface HeaderCarrier {
  headers?: Record<string, HeaderValue>;
}

/** Returns the single header value, or undefined for missing/duplicated headers. */
export function singleHeader(value: HeaderValue): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Timing-safe secret comparison that fails closed: an unset/empty expected
 * secret or a missing/duplicated provided value never matches. Both sides are
 * hashed first so the comparison does not leak length.
 */
export function timingSafeSecretEqual(
  provided: HeaderValue,
  expected: string | undefined,
): boolean {
  const candidate = singleHeader(provided);
  if (!candidate || !expected) return false;
  const candidateHash = createHash('sha256').update(candidate).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(candidateHash, expectedHash);
}

export interface CorsOptions {
  origin: false | string[];
  credentials: false;
  methods: string[];
  allowedHeaders: string[];
  maxAge: number;
  optionsSuccessStatus: number;
}

/**
 * Parses `CORS_ORIGINS` into an exact allowlist. Wildcards are dropped, never
 * honored: `*` alone (or an unset/empty value) allows no browser origin.
 */
export function parseCorsOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0 && origin !== '*');
  return [...new Set(origins)];
}

/**
 * Fail-closed CORS: no allowlist means `origin: false` (no
 * Access-Control-Allow-Origin is ever emitted). Credentials stay off because
 * this API authenticates with Bearer tokens, not cookies, and the proxy
 * headers (`x-proxy-secret`, `x-client-ip`) are server-to-server only, so
 * they are deliberately not browser-allowlisted.
 */
export function resolveCorsOptions(
  raw: string | undefined = process.env.CORS_ORIGINS,
): CorsOptions {
  const origins = parseCorsOrigins(raw);
  return {
    origin: origins.length > 0 ? origins : false,
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  };
}

export interface TrackerRequest extends HeaderCarrier {
  ip?: string;
  socket?: { remoteAddress?: string };
}

/**
 * Resolves the throttling tracker key for a request.
 *
 * All browser traffic reaches this API through the frontend server, so
 * `req.ip` alone would bucket every visitor under the frontend's shared IP.
 * The frontend forwards the real client IP as `x-client-ip`, but that header
 * is only trusted when `x-proxy-secret` matches `PROXY_SHARED_SECRET`
 * (timing-safe, fail-closed when unset). Direct callers therefore cannot
 * spoof `x-client-ip` (or `x-forwarded-for`, which is never read here and
 * `trust proxy` stays off) to escape their own rate-limit bucket.
 */
export function resolveTrackerIp(
  request: TrackerRequest,
  proxySecret: string | undefined = process.env.PROXY_SHARED_SECRET,
): string {
  const headers = request.headers ?? {};
  if (timingSafeSecretEqual(headers['x-proxy-secret'], proxySecret)) {
    const forwarded = singleHeader(headers['x-client-ip'])?.trim();
    if (forwarded && isIP(forwarded)) return forwarded;
  }
  return request.ip ?? request.socket?.remoteAddress ?? 'unknown';
}
