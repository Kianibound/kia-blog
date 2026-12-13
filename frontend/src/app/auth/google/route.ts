import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { loginErrorPath } from "@/lib/oauth/flow";
import { beginOAuth, oauthFlowCookie, oauthNextCookie } from "@/lib/oauth/server";
import { safeRedirectPath } from "@/lib/session/csrf";

export const dynamic = "force-dynamic";

/** Starts the Google browser flow; the verifier never leaves the server. */
export async function GET(request: Request) {
  const result = await beginOAuth("google");
  if (result.status !== "ok")
    return NextResponse.redirect(
      new URL(loginErrorPath(result.reason), request.url),
    );
  const jar = await cookies();
  jar.set(oauthFlowCookie(result.flowId));
  const next = safeRedirectPath(new URL(request.url).searchParams.get("next"), "/");
  if (next !== "/") jar.set(oauthNextCookie(next));
  return NextResponse.redirect(result.authorizationUrl);
}
