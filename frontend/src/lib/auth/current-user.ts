import "server-only";
import { cache } from "react";
import { parseAuthenticatedUser } from "./nest-auth.ts";
import type { AuthenticatedUser } from "./nest-auth.ts";
import { UnauthenticatedError } from "../session/errors.ts";
import { readAuthenticated } from "../session/server.ts";
import { retryUnavailable } from "./retry.ts";

export type PublicAccount = {
  user: AuthenticatedUser;
  csrfToken: string;
};

export type AccountLookup =
  | { status: "authenticated"; account: PublicAccount }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

/**
 * Distinguishes a terminal invalid session from a temporary Nest/store
 * failure. Only the terminal case clears the cookie (inside readAuthenticated).
 */
// React cache(): layout + page (article/dashboard) share one session read
// per request. Still request-scoped and private; nothing is shared across
// users or cached beyond the request.
async function lookupOnce(): Promise<AccountLookup> {
  try {
    const result = await readAuthenticated(async ({ read, getCsrfToken }) => {
      const response = await read("/auth/me");
      if (!response.ok) return { status: "unavailable" } as const;
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return { status: "unavailable" } as const;
      }
      const user = parseAuthenticatedUser(payload);
      if (!user) return { status: "unavailable" } as const;
      return {
        status: "authenticated",
        account: { user, csrfToken: await getCsrfToken() },
      } as const;
    });
    return result ?? { status: "unauthenticated" };
  } catch (error) {
    return error instanceof UnauthenticatedError
      ? { status: "unauthenticated" }
      : { status: "unavailable" };
  }
}

// A cold backend can time out the first /auth/me hop; retry inside the
// same request (see retry.ts) so the dashboard lands its content on the
// first visit instead of the unavailable page + manual refreshes.
// Terminal unauthenticated is never retried.
export const lookupPublicAccount = cache(
  async (): Promise<AccountLookup> => retryUnavailable(lookupOnce),
);

/** Public header identity; temporary failures are not treated as logout. */
export async function getPublicAccount(): Promise<PublicAccount | null> {
  const result = await lookupPublicAccount();
  return result.status === "authenticated" ? result.account : null;
}
