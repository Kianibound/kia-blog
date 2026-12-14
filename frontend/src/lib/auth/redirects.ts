import { safeRedirectPath } from "../session/csrf.ts";

/**
 * Where logout lands: the page the reader was on, so signing out from
 * the navbar never dumps them on the login page. Only auth-only pages
 * (the dashboard tree and the auth screens themselves) cannot be
 * stayed on — those go home instead. The return target is validated
 * with safeRedirectPath, so a tampered form field cannot turn logout
 * into an open redirect.
 */
export function postLogoutPath(returnTo: unknown, failed = false): string {
  const path = safeRedirectPath(returnTo, "/");
  const pathname = path.split(/[?#]/)[0] ?? "/";
  const authOnly =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/session/");
  const url = new URL(authOnly ? "/" : path, "http://logout.internal");
  // Drop stale auth markers so the landing toast/context reset fires
  // exactly once for this logout.
  url.searchParams.delete("loggedIn");
  url.searchParams.delete("loggedOut");
  url.searchParams.delete("logout");
  url.searchParams.delete("role");
  if (failed) url.searchParams.set("logout", "error");
  else url.searchParams.set("loggedOut", "1");
  return `${url.pathname}${url.search}`;
}

/**
 * Explicit OAuth return target, or null when the flow was started
 * without one (plain login page -> the callback's dashboard default).
 * An explicit "/" (bookmark modal on the home page) MUST be kept:
 * treating it as "no target" is what sent bookmark logins from home
 * to the dashboard.
 */
export function oauthReturnPath(next: unknown): string | null {
  if (typeof next !== "string" || next.length === 0) return null;
  return safeRedirectPath(next, "/");
}
