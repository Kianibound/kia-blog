import type { AuthenticatedUser } from "./auth/nest-auth";

/**
 * Non-sensitive navbar hint cookie. It carries ONLY what the header shell
 * needs to paint instantly (signed-in or not, can-write, avatar URL,
 * initial letter) — never a token, email or role name — and it is never
 * trusted for authorization: the viewer context still resolves the real
 * session and reconciles the shell, clearing the hint on guest/logout.
 */
export const VIEWER_HINT_COOKIE = "kia_viewer_hint";

/** Hint for a verified user; carries no email, role name or token. */
export function hintForUser(user: AuthenticatedUser): ViewerHint {
  const label = user.name ?? user.email.split("@")[0] ?? user.username;
  return {
    auth: true,
    canWrite: user.role === "AUTHOR" || user.role === "ADMIN",
    avatarUrl: user.avatarUrl,
    initial: Array.from(label)[0] ?? "",
  };
}

export type ViewerHint = {
  auth: boolean;
  canWrite: boolean;
  avatarUrl: string | null;
  initial: string;
};

export function encodeViewerHint(hint: ViewerHint): string {
  const payload = JSON.stringify({
    a: hint.auth ? 1 : 0,
    w: hint.canWrite ? 1 : 0,
    av:
      hint.avatarUrl && hint.avatarUrl.length <= 400 ? hint.avatarUrl : null,
    i: hint.initial.slice(0, 2),
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export function decodeViewerHint(value: string | undefined): ViewerHint | null {
  if (!value) return null;
  try {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (record.a !== 0 && record.a !== 1) return null;
    return {
      auth: record.a === 1,
      canWrite: record.w === 1,
      avatarUrl:
        typeof record.av === "string" && record.av.startsWith("https://")
          ? record.av
          : null,
      initial: typeof record.i === "string" ? record.i.slice(0, 2) : "",
    };
  } catch {
    return null;
  }
}

/** Client-side read (document.cookie) for the instant header shell. */
export function readViewerHintCookie(): ViewerHint | null {
  if (typeof document === "undefined") return null;
  const prefix = `${VIEWER_HINT_COOKIE}=`;
  const entry = document.cookie
    .split("; ")
    .find((part) => part.startsWith(prefix));
  return entry ? decodeViewerHint(entry.slice(prefix.length)) : null;
}
