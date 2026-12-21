// Verification/reset URLs are credential-bearing links. They may only be
// echoed in an API response when an operator explicitly opted in for a
// non-production environment. A missing/unset NODE_ENV must fail closed,
// never open: both conditions are required.
export function allowDevAuthLinks(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.ALLOW_DEV_AUTH_LINKS === 'true' && env.NODE_ENV !== 'production';
}
