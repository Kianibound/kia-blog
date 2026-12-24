import { AuthForm } from "@/components/public/auth-form";
import { oauthErrorMessage } from "@/i18n/messages/oauth.fa";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { loginAction, resendVerificationAction } from "../auth-actions";
import { getPublicAccount } from "@/lib/auth/current-user";
import { safeRedirectPath } from "@/lib/session/csrf";
import { redirect } from "next/navigation";

export const metadata = { title: "ورود" };
export const dynamic = "force-dynamic";

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  // A signed-in reader never sees the login form (or a stale
  // ?registered=1 notice): send them to their target or home. An
  // unavailable backend falls through to the form, never a lockout.
  if (await getPublicAccount()) {
    const target = safeRedirectPath(single(params.next), "/");
    redirect(
      target === "/login" || target === "/register" ||
        target.startsWith("/login?") || target.startsWith("/register?")
        ? "/"
        : target,
    );
  }
  const token = getAuthFormToken();
  const oauthNotice =
    single(params.error) === "oauth"
      ? oauthErrorMessage(single(params.reason))
      : undefined;
  // registered=1 is not a transient notice: it opens the
  // persistent verify-email panel (RegisteredNotice), which stays
  // until the reader closes it or signs in.
  const registeredNotice = single(params.registered) === "1";
  const notice =
    oauthNotice ??
    (single(params.loggedOut) === "1"
        ? "از حساب خود خارج شدید."
        : single(params.logout) === "error"
          ? "خروج کامل نشد. دوباره تلاش کنید."
          : undefined);

  return (
    <AuthForm
      mode="login"
      action={loginAction}
      csrfToken={token ?? ""}
      next={single(params.next) ?? "/"}
      notice={notice}
      registeredNotice={registeredNotice}
      loggedOutLanding={single(params.loggedOut) === "1"}
      resendVerificationAction={resendVerificationAction}
      available={token !== null}
    />
  );
}
