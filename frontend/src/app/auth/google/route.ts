import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { loginErrorPath } from "@/lib/oauth/flow";
import {
  beginOAuth,
  clearedOAuthNextCookie,
  oauthFlowCookie,
  oauthNextCookie,
} from "@/lib/oauth/server";
import { oauthReturnPath } from "@/lib/auth/redirects";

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
  // An explicit return target is kept verbatim — including "/"
  // (bookmark modal on home); dropping it used to send those logins
  // to the dashboard. No target clears any stale cookie from an
  // abandoned earlier flow, so the plain login keeps its default.
  const next = oauthReturnPath(new URL(request.url).searchParams.get("next"));
  if (next !== null) jar.set(oauthNextCookie(next));
  else jar.set(clearedOAuthNextCookie());
  return NextResponse.redirect(result.authorizationUrl);
}
