// Single canonical form for account emails: surrounding whitespace and
// letter case must never create or miss a distinct account.
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
