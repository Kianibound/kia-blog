import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/session/csrf";
import { clearBrowserSession } from "@/lib/session/server";

export const dynamic = "force-dynamic";

/**
 * RSC pages cannot set cookies; this route performs terminal cleanup.
 * It is a state-changing GET (drops the session cookie), so a cross-site
 * trigger (e.g. an <img> on another site forcing a logout) is refused via
 * Sec-Fetch-Site when the browser sends it. Same-origin redirects and
 * direct navigation (same-origin / none / absent) keep working.
 */
export async function GET(request: Request) {
  const next = safeRedirectPath(
    new URL(request.url).searchParams.get("next"),
    "/dashboard",
  );
  if (request.headers.get("sec-fetch-site") !== "cross-site")
    await clearBrowserSession();
  redirect(`/login?next=${encodeURIComponent(next)}`);
}
