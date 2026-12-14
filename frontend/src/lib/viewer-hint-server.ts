import "server-only";
import { cookies } from "next/headers";
import {
  encodeViewerHint,
  hintForUser,
  VIEWER_HINT_COOKIE,
  type ViewerHint,
} from "./viewer-hint";
import type { AuthenticatedUser } from "./auth/nest-auth";

export { hintForUser };
export type { AuthenticatedUser };

/**
 * Write/clear the display-only navbar hint. Called at the moment the
 * session changes (login, modal login/register, OAuth callback,
 * logout) — not only when the viewer context later resolves — so the
 * very next page entry paints the correct account corner even if the
 * backend is cold and the context fetch has to retry. Best-effort:
 * the hint is paint speed only, never authorization.
 */
export async function writeViewerHintCookie(
  hint: ViewerHint | null,
): Promise<void> {
  try {
    const jar = await cookies();
    jar.set(
      VIEWER_HINT_COOKIE,
      encodeViewerHint(
        hint ?? { auth: false, canWrite: false, avatarUrl: null, initial: "" },
      ),
      {
        path: "/",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        secure: process.env.NODE_ENV === "production",
      },
    );
  } catch {
    // Hint is best-effort paint speed only.
  }
}

export async function writeViewerHintForUser(
  user: AuthenticatedUser,
): Promise<void> {
  await writeViewerHintCookie(hintForUser(user));
}
