import type { FetchLike } from "../session/types.ts";

export type AuthenticatedUser = {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  role: "USER" | "AUTHOR" | "ADMIN";
};

export type LoginResult = {
  accessToken: string;
  refreshToken: string;
  user: AuthenticatedUser;
};

export type RegisterResult = {
  user: AuthenticatedUser;
};

export type AuthFailureKind =
  | "admin-portal-required"
  | "invalid-credentials"
  | "duplicate-email"
  | "rate-limit"
  | "validation"
  | "unavailable"
  | "uncertain"
  | "protocol";

/** Errors never carry credentials, tokens or upstream response bodies. */
export class AuthRequestError extends Error {
  readonly kind: AuthFailureKind;

  constructor(kind: AuthFailureKind) {
    super(kind);
    this.name = "AuthRequestError";
    this.kind = kind;
  }
}

export type AuthClientOptions = {
  apiBaseUrl: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Server-only client-IP forwarding + proxy secret headers. */
  proxyHeaders?: Record<string, string>;
};

const ROLES = new Set(["USER", "AUTHOR", "ADMIN"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Role is always the server-provided role; callers never choose it. */
export function parseAuthenticatedUser(
  value: unknown,
): AuthenticatedUser | null {
  if (!isRecord(value) || !isRecord(value.role)) return null;
  if (
    !nonEmpty(value.id) ||
    !nonEmpty(value.email) ||
    !nonEmpty(value.username) ||
    !nonEmpty(value.role.name) ||
    !ROLES.has(value.role.name) ||
    !(value.name === null || typeof value.name === "string") ||
    !(value.avatarUrl === null ||
      value.avatarUrl === undefined ||
      typeof value.avatarUrl === "string")
  )
    return null;
  return {
    id: value.id,
    email: value.email,
    username: value.username,
    name: value.name,
    avatarUrl: typeof value.avatarUrl === "string" ? value.avatarUrl : null,
    role: value.role.name as AuthenticatedUser["role"],
  };
}

export async function loginWithNest(
  credentials: { email: string; password: string },
  options: AuthClientOptions & {
    /** Dedicated admin portal: separate endpoint + shared secret header. */
    adminPortalSecret?: string;
  },
): Promise<LoginResult> {
  const payload = await postAuth(
    options,
    options.adminPortalSecret ? "/auth/admin-login" : "/auth/login",
    { email: credentials.email, password: credentials.password },
    options.adminPortalSecret
      ? { "x-admin-portal-secret": options.adminPortalSecret }
      : undefined,
  );
  const user = parseAuthenticatedUser(payload.user);
  if (
    !user ||
    !nonEmpty(payload.accessToken) ||
    !nonEmpty(payload.refreshToken)
  )
    throw new AuthRequestError("protocol");
  return {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    user,
  };
}

export async function registerWithNest(
  credentials: {
    email: string;
    password: string;
    confirmPassword: string;
    name?: string;
  },
  options: AuthClientOptions,
): Promise<RegisterResult> {
  // USER-only: no role or username is sent from the browser. The display
  // name is optional; the backend defaults it to the resolved username.
  const payload = await postAuth(options, "/auth/register", {
    email: credentials.email,
    password: credentials.password,
    confirmPassword: credentials.confirmPassword,
    ...(credentials.name ? { name: credentials.name } : {}),
  });
  const user = parseAuthenticatedUser(payload.user);
  if (!user || user.role !== "USER")
    throw new AuthRequestError("protocol");
  return { user };
}

function failureForStatus(status: number): AuthFailureKind {
  if (status === 401 || status === 403) return "invalid-credentials";
  if (status === 409) return "duplicate-email";
  if (status === 429) return "rate-limit";
  if (status === 400 || status === 422) return "validation";
  if (status >= 500) return "unavailable";
  return "protocol";
}

async function postAuth(
  options: AuthClientOptions,
  path: string,
  body: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Promise<Record<string, unknown>> {
  const fetchImpl =
    options.fetchImpl ?? ((input: string | URL, init?: RequestInit) =>
      fetch(input, init));
  let response: Response;
  try {
    response = await fetchImpl(new URL(path, options.apiBaseUrl), {
      method: "POST",
      headers: {
        ...options.proxyHeaders,
        ...extraHeaders,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch {
    // The request may or may not have reached Nest; callers must not retry
    // blindly (registration) or claim success (login).
    throw new AuthRequestError("uncertain");
  }

  if (!response.ok) {
    // The one error code the UI acts on: a correct admin password on
    // the public login page. Everything else stays a generic kind;
    // upstream bodies are never surfaced.
    if (response.status === 403) {
      const body: unknown = await response.json().catch(() => null);
      if (isRecord(body) && body.code === "ADMIN_PORTAL_REQUIRED")
        throw new AuthRequestError("admin-portal-required");
    }
    throw new AuthRequestError(failureForStatus(response.status));
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AuthRequestError("protocol");
  }
  if (!isRecord(payload)) throw new AuthRequestError("protocol");
  return payload;
}

/**
 * Email verification + password reset. The backend answers
 * forgot-password / resend-verification generically (no account
 * enumeration), so success here only means "request accepted".
 * Tokens are one-time, hashed at rest server-side, and only ever
 * travel from this server to Nest in a POST body.
 */
export async function requestPasswordReset(
  email: string,
  options: AuthClientOptions,
): Promise<void> {
  await postAuth(options, "/auth/forgot-password", { email });
}

export async function resendVerificationEmail(
  email: string,
  options: AuthClientOptions,
): Promise<void> {
  await postAuth(options, "/auth/resend-verification", { email });
}

export async function verifyEmailWithToken(
  token: string,
  options: AuthClientOptions,
): Promise<void> {
  await postAuth(options, "/auth/verify-email", { token });
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
  options: AuthClientOptions,
): Promise<void> {
  await postAuth(options, "/auth/reset-password", { token, newPassword });
}
