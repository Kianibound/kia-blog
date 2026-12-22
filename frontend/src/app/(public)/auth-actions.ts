"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { loadAppOrigin, loadApiBaseUrl } from "@/lib/session/config";
import {
  createBrowserSession,
  handleLogoutMutation,
} from "@/lib/session/server";
import {
  loginWithNest,
  registerWithNest,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  verifyEmailWithToken,
} from "@/lib/auth/nest-auth";
import { backendProxyHeaders } from "@/lib/backend-proxy-server";
import { loadAuthCsrfSecret } from "@/lib/auth/csrf-token";
import {
  executeForgotPassword,
  executeLogin,
  executeRegister,
  executeResendVerification,
  executeResetPassword,
  executeVerifyEmail,
} from "@/lib/auth/action-flow";
import { assertSameOrigin, safeRedirectPath } from "@/lib/session/csrf";
import {
  authFailureMessage,
  recoveryFailureMessage,
  type AuthFormState,
  type ModalAuthFormState,
  type RecoveryFormState,
} from "@/lib/auth/form-state";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { postLogoutPath } from "@/lib/auth/redirects";
import {
  writeViewerHintCookie,
  writeViewerHintForUser,
} from "@/lib/viewer-hint-server";

function readField(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "");
}

export async function loginAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  let result: Awaited<ReturnType<typeof executeLogin>>;
  try {
    const requestHeaders = await headers();
    result = await executeLogin(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        next: formData.get("next"),
        csrfToken: formData.get("csrfToken"),
        origin: requestHeaders.get("origin"),
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        loginNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) => loginWithNest(credentials, { apiBaseUrl: loadApiBaseUrl(), proxyHeaders })),
        createSession: createBrowserSession,
      },
    );
  } catch {
    return {
      status: "error",
      message: authFailureMessage("unavailable", "login"),
    };
  }

  if (result.status !== "success") return result;
  // Paint the signed-in shell on the very next entry, even if the
  // viewer-context fetch then hits a cold backend.
  await writeViewerHintForUser(result.user);
  const target = result.redirectTo.startsWith("/") ? result.redirectTo : "/";
  redirect(
    `${target}${target.includes("?") ? "&" : "?"}loggedIn=1&role=${result.user.role}`,
  );
}

export async function registerAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  let result: Awaited<ReturnType<typeof executeRegister>>;
  try {
    const requestHeaders = await headers();
    result = await executeRegister(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        confirmPassword: readField(formData, "confirmPassword"),
        name: readField(formData, "name"),
        csrfToken: formData.get("csrfToken"),
        origin: requestHeaders.get("origin"),
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        registerNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) => registerWithNest(credentials, { apiBaseUrl: loadApiBaseUrl(), proxyHeaders })),
      },
    );
  } catch {
    return {
      status: "error",
      message: authFailureMessage("unavailable", "register"),
    };
  }

  if (result.status === "error") return result;
  const next = safeRedirectPath(formData.get("next"), "/");
  redirect(next === "/" ? "/login?registered=1" : `/login?registered=1&next=${encodeURIComponent(next)}`);
}

async function performLogout(formData: FormData): Promise<boolean> {
  const requestHeaders = await headers();
  const request = new Request("http://session.internal/logout", {
    method: "POST",
    headers: {
      origin: requestHeaders.get("origin") ?? "",
      "x-csrf-token": readField(formData, "csrfToken"),
    },
  });

  let failed = false;
  try {
    await handleLogoutMutation(request);
  } catch {
    failed = true;
  }
  if (!failed) await writeViewerHintCookie(null);
  return !failed;
}

export async function logoutAction(formData: FormData): Promise<void> {
  const ok = await performLogout(formData);
  // Stay on the page the reader signed out from (home, article, …);
  // only auth-only pages (dashboard) land home instead of the login
  // page. A failed logout also stays put and surfaces a toast there.
  redirect(postLogoutPath(formData.get("returnTo"), !ok));
}

/**
 * In-place logout for the navbar/dashboard entry: no redirect, so
 * the client can swap the header to guest optimistically in the
 * click frame and let this run in the background — no blank header
 * slot, no page refresh, no navigation away from the current page
 * (the client itself sends dashboard logouts home). Same Origin +
 * CSRF checks as logoutAction, via the shared performLogout.
 */
export async function logoutInPlaceAction(
  formData: FormData,
): Promise<{ ok: boolean }> {
  return { ok: await performLogout(formData) };
}

/** CSRF token for the in-place bookmark auth modal (fetched on open,
 *  so static/ISR public pages carry no token in their HTML). */
export async function bookmarkAuthTokenAction(): Promise<string> {
  // Token issuance is a POST; require our own Origin explicitly (on top of
  // Next's built-in server-action origin check) and fail closed.
  try {
    const requestHeaders = await headers();
    assertSameOrigin(requestHeaders.get("origin"), loadAppOrigin());
  } catch {
    return "";
  }
  return getAuthFormToken() ?? "";
}

/** Modal login: identical checks to the login page, but returns a
 *  success marker instead of redirecting so the modal can close and
 *  the pending bookmark completes on the same page. */
export async function modalLoginAction(
  _previous: ModalAuthFormState,
  formData: FormData,
): Promise<ModalAuthFormState> {
  try {
    const requestHeaders = await headers();
    const result = await executeLogin(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        next: "/",
        csrfToken: formData.get("csrfToken"),
        origin: requestHeaders.get("origin"),
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        loginNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) => loginWithNest(credentials, { apiBaseUrl: loadApiBaseUrl(), proxyHeaders })),
        createSession: createBrowserSession,
      },
    );
    if (result.status !== "success") return result;
    await writeViewerHintForUser(result.user);
    return { status: "success", message: "خوش برگشتی!" };
  } catch {
    return {
      status: "error",
      message: authFailureMessage("unavailable", "login"),
    };
  }
}

/** Modal register: creates the account and signs in immediately, so
 *  the pending bookmark completes without a second login step. */
export async function modalRegisterAction(
  _previous: ModalAuthFormState,
  formData: FormData,
): Promise<ModalAuthFormState> {
  try {
    const requestHeaders = await headers();
    const origin = requestHeaders.get("origin");
    const registered = await executeRegister(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        confirmPassword: readField(formData, "confirmPassword"),
        name: readField(formData, "name"),
        csrfToken: formData.get("csrfToken"),
        origin,
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        registerNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) => registerWithNest(credentials, { apiBaseUrl: loadApiBaseUrl(), proxyHeaders })),
      },
    );
    if (registered.status === "error") return registered;
    const result = await executeLogin(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        next: "/",
        csrfToken: formData.get("csrfToken"),
        origin,
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        loginNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) => loginWithNest(credentials, { apiBaseUrl: loadApiBaseUrl(), proxyHeaders })),
        createSession: createBrowserSession,
      },
    );
    if (result.status !== "success") return result;
    await writeViewerHintForUser(result.user);
    return { status: "success", message: "حسابت ساخته شد؛ خوش اومدی!" };
  } catch {
    return {
      status: "error",
      message: authFailureMessage("unavailable", "register"),
    };
  }
}


/* ------------------------------------------------------------------ */
/* Email verification + password reset actions.                        */
/* Results return as form state and render under the same form;        */
/* no alert, no page-level notification, no redirect on success.       */
/* ------------------------------------------------------------------ */

async function recoveryDeps() {
  const requestHeaders = await headers();
  return {
    origin: requestHeaders.get("origin"),
    expectedOrigin: loadAppOrigin(),
    csrfSecret: loadAuthCsrfSecret(),
    nest: async () => ({
      apiBaseUrl: loadApiBaseUrl(),
      proxyHeaders: await backendProxyHeaders(),
    }),
  };
}

export async function forgotPasswordAction(
  _previous: RecoveryFormState,
  formData: FormData,
): Promise<RecoveryFormState> {
  try {
    const deps = await recoveryDeps();
    return await executeForgotPassword(
      {
        email: readField(formData, "email"),
        csrfToken: formData.get("csrfToken"),
        origin: deps.origin,
      },
      {
        expectedOrigin: deps.expectedOrigin,
        csrfSecret: deps.csrfSecret,
        requestReset: async (email) =>
          requestPasswordReset(email, await deps.nest()),
      },
    );
  } catch {
    return {
      status: "error",
      message: recoveryFailureMessage("unavailable", "forgot-password"),
    };
  }
}

export async function resendVerificationAction(
  _previous: RecoveryFormState,
  formData: FormData,
): Promise<RecoveryFormState> {
  try {
    const deps = await recoveryDeps();
    return await executeResendVerification(
      {
        email: readField(formData, "email"),
        csrfToken: formData.get("csrfToken"),
        origin: deps.origin,
      },
      {
        expectedOrigin: deps.expectedOrigin,
        csrfSecret: deps.csrfSecret,
        resendVerification: async (email) =>
          resendVerificationEmail(email, await deps.nest()),
      },
    );
  } catch {
    return {
      status: "error",
      message: recoveryFailureMessage("unavailable", "resend-verification"),
    };
  }
}

export async function verifyEmailAction(
  _previous: RecoveryFormState,
  formData: FormData,
): Promise<RecoveryFormState> {
  try {
    const deps = await recoveryDeps();
    return await executeVerifyEmail(
      {
        token: readField(formData, "token"),
        csrfToken: formData.get("csrfToken"),
        origin: deps.origin,
      },
      {
        expectedOrigin: deps.expectedOrigin,
        csrfSecret: deps.csrfSecret,
        verifyEmail: async (token) =>
          verifyEmailWithToken(token, await deps.nest()),
      },
    );
  } catch {
    return {
      status: "error",
      message: recoveryFailureMessage("unavailable", "verify-email"),
    };
  }
}

export async function resetPasswordAction(
  _previous: RecoveryFormState,
  formData: FormData,
): Promise<RecoveryFormState> {
  try {
    const deps = await recoveryDeps();
    return await executeResetPassword(
      {
        token: readField(formData, "token"),
        password: readField(formData, "password"),
        confirmPassword: readField(formData, "confirmPassword"),
        csrfToken: formData.get("csrfToken"),
        origin: deps.origin,
      },
      {
        expectedOrigin: deps.expectedOrigin,
        csrfSecret: deps.csrfSecret,
        resetPassword: async (token, newPassword) =>
          resetPasswordWithToken(token, newPassword, await deps.nest()),
      },
    );
  } catch {
    return {
      status: "error",
      message: recoveryFailureMessage("unavailable", "reset-password"),
    };
  }
}


/**
 * Dedicated admin login. The page path and the portal secret live
 * only in server env (ADMIN_LOGIN_PATH / ADMIN_LOGIN_SECRET); the
 * secret is sent server-to-server to Nest, which rejects ADMIN
 * accounts on the public login endpoint and non-admin accounts here.
 * Result renders under the same form — no alert, no notification.
 */
export async function adminLoginAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const adminPortalSecret = process.env.ADMIN_LOGIN_SECRET?.trim();
  if (!adminPortalSecret)
    return {
      status: "error",
      message: authFailureMessage("unavailable", "login"),
    };
  let result: Awaited<ReturnType<typeof executeLogin>>;
  try {
    const requestHeaders = await headers();
    result = await executeLogin(
      {
        email: readField(formData, "email"),
        password: readField(formData, "password"),
        next: "/dashboard",
        csrfToken: formData.get("csrfToken"),
        origin: requestHeaders.get("origin"),
      },
      {
        expectedOrigin: loadAppOrigin(),
        csrfSecret: loadAuthCsrfSecret(),
        loginNest: (credentials) =>
          backendProxyHeaders().then((proxyHeaders) =>
            loginWithNest(credentials, {
              apiBaseUrl: loadApiBaseUrl(),
              proxyHeaders,
              adminPortalSecret,
            }),
          ),
        createSession: createBrowserSession,
      },
    );
  } catch {
    return {
      status: "error",
      message: authFailureMessage("unavailable", "login"),
    };
  }
  if (result.status !== "success") return result;
  await writeViewerHintForUser(result.user);
  redirect(`/dashboard?loggedIn=1&role=${result.user.role}`);
}
