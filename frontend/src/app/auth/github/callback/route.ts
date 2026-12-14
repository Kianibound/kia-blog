import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginErrorPath } from "@/lib/oauth/flow";
import {
  clearedOAuthFlowCookie,
  clearedOAuthNextCookie,
  completeOAuth,
  oauthFlowCookieName,
  oauthNextCookieName,
} from "@/lib/oauth/server";
import { safeRedirectPath } from "@/lib/session/csrf";
import { createBrowserSession, clearBrowserSession } from "@/lib/session/server";
import {
  writeViewerHintCookie,
  writeViewerHintForUser,
} from "@/lib/viewer-hint-server";

export const dynamic = "force-dynamic";

/** Provider redirect target; exchanges the code server-to-server. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const flowId = jar.get(oauthFlowCookieName())?.value;
  const next = safeRedirectPath(jar.get(oauthNextCookieName())?.value, "/dashboard");
  jar.set(clearedOAuthFlowCookie());
  jar.set(clearedOAuthNextCookie());

  const result = await completeOAuth("github", {
    flowId,
    state: params.get("state"),
    code: params.get("code"),
    error: params.get("error"),
  });
  if (result.status !== "success") {
    // Never leave a pre-existing session behind a failed OAuth attempt.
    await clearBrowserSession();
    await writeViewerHintCookie(null);
    redirect(loginErrorPath(result.reason));
  }
  await createBrowserSession(result.tokens);
  await writeViewerHintForUser(result.user);
  // Return target came from our own httpOnly cookie and was validated
  // with safeRedirectPath, so no open redirect.
  redirect(next);
}
