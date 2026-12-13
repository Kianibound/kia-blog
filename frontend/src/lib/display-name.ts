/**
 * Display username: the part of the email before @ (owner request),
 * never the generated random username (user_<hex>). Routing keeps using
 * the real username; this is display only.
 */
export function displayUsername(email: string | null | undefined, username: string): string {
  const prefix = email?.split("@")[0]?.trim();
  return prefix ? prefix : username;
}

export function displayName(
  name: string | null | undefined,
  email: string | null | undefined,
  username: string,
): string {
  return name?.trim() || displayUsername(email, username);
}
