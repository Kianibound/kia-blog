import {
  AuthRequestError,
  type AuthenticatedUser,
  type LoginResult,
  type RegisterResult,
} from "./nest-auth.ts";
import {
  authFailureMessage,
  recoveryFailureMessage,
  validateEmailValue,
  type AuthFormState,
  type RecoveryFormState,
  type RecoveryOperation,
} from "./form-state.ts";
import { assertTrustedMutation } from "./action-guard.ts";
import { safeRedirectPath } from "../session/csrf.ts";
import { CsrfError } from "../session/errors.ts";
import {
  validatePasswordCharacters,
  validateRegistrationPasswords,
} from "../registration-validation.ts";

export type LoginSuccess = {
  status: "success";
  redirectTo: string;
  user: AuthenticatedUser;
};

export type LoginDeps = {
  expectedOrigin: string;
  csrfSecret: Buffer;
  loginNest(credentials: {
    email: string;
    password: string;
  }): Promise<LoginResult>;
  createSession(tokens: {
    accessToken: string;
    refreshToken: string;
  }): Promise<unknown>;
  now?: number;
};

export type RegisterDeps = {
  expectedOrigin: string;
  csrfSecret: Buffer;
  registerNest(credentials: {
    email: string;
    password: string;
    confirmPassword: string;
    name?: string;
  }): Promise<RegisterResult>;
  now?: number;
};

function rejected(
  error: unknown,
  operation: "login" | "register",
): AuthFormState {
  if (error instanceof CsrfError)
    return {
      status: "error",
      message: "درخواست از منبع معتبر ارسال نشد. صفحه را دوباره بارگذاری کنید.",
    };
  if (error instanceof AuthRequestError)
    return {
      status: "error",
      message: authFailureMessage(error.kind, operation),
    };
  return {
    status: "error",
    message: authFailureMessage("unavailable", operation),
  };
}

export async function executeLogin(
  input: {
    email: string;
    password: string;
    next: unknown;
    csrfToken: unknown;
    origin: string | null;
  },
  deps: LoginDeps,
): Promise<LoginSuccess | AuthFormState> {
  const email = input.email.trim();
  const emailError = validateEmailValue(email);
  const passwordError = validatePasswordCharacters(input.password);
  if (emailError || passwordError)
    return {
      status: "error",
      message: emailError || passwordError,
      field: emailError ? "email" : "password",
    };

  try {
    assertTrustedMutation({
      origin: input.origin,
      expectedOrigin: deps.expectedOrigin,
      csrfToken: input.csrfToken,
      csrfSecret: deps.csrfSecret,
      now: deps.now,
    });
  } catch (error) {
    return rejected(error, "login");
  }

  let result: LoginResult;
  try {
    result = await deps.loginNest({ email, password: input.password });
  } catch (error) {
    return rejected(error, "login");
  }

  try {
    // A session store failure is not an authentication verdict: Nest already
    // issued credentials, but no browser session exists yet.
    await deps.createSession({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch {
    return {
      status: "error",
      message: authFailureMessage("uncertain", "login"),
    };
  }

  return {
    status: "success",
    redirectTo: safeRedirectPath(input.next, "/"),
    user: result.user,
  };
}

export async function executeRegister(
  input: {
    email: string;
    password: string;
    confirmPassword: string;
    name: string;
    csrfToken: unknown;
    origin: string | null;
  },
  deps: RegisterDeps,
): Promise<AuthFormState | { status: "registered" }> {
  const email = input.email.trim();
  const emailError = validateEmailValue(email);
  const passwords = validateRegistrationPasswords(
    input.password,
    input.confirmPassword,
  );
  if (emailError || passwords.password || passwords.confirmPassword)
    return {
      status: "error",
      message: emailError || passwords.password || passwords.confirmPassword,
      field: emailError
        ? "email"
        : passwords.password
          ? "password"
          : "confirmPassword",
    };

  try {
    assertTrustedMutation({
      origin: input.origin,
      expectedOrigin: deps.expectedOrigin,
      csrfToken: input.csrfToken,
      csrfSecret: deps.csrfSecret,
      now: deps.now,
    });
  } catch (error) {
    return rejected(error, "register");
  }

  try {
    const result = await deps.registerNest({
      email,
      password: input.password,
      confirmPassword: input.confirmPassword,
      name: input.name?.trim() || undefined,
    });
    if (result.user.role !== "USER")
      return {
        status: "error",
        message: authFailureMessage("protocol", "register"),
      };
  } catch (error) {
    return rejected(error, "register");
  }

  return { status: "registered" };
}


/* ------------------------------------------------------------------ */
/* Email verification + password reset                                 */
/*                                                                     */
/* Same Origin + CSRF guard as login/register. Results return as form  */
/* state and render under the form — never an alert or a page toast.   */
/* Forgot/resend success wording is generic on purpose: it must not    */
/* reveal whether the account exists or is already verified.           */
/* ------------------------------------------------------------------ */

export type RecoveryDeps = {
  expectedOrigin: string;
  csrfSecret: Buffer;
  now?: number;
};

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

function recoveryRejected(
  error: unknown,
  operation: RecoveryOperation,
): RecoveryFormState {
  if (error instanceof CsrfError)
    return {
      status: "error",
      message: "درخواست از منبع معتبر ارسال نشد. صفحه را دوباره بارگذاری کنید.",
    };
  if (error instanceof AuthRequestError)
    return {
      status: "error",
      message: recoveryFailureMessage(error.kind, operation),
    };
  return {
    status: "error",
    message: recoveryFailureMessage("unavailable", operation),
  };
}

function guardRecovery(
  input: { csrfToken: unknown; origin: string | null },
  deps: RecoveryDeps,
  operation: RecoveryOperation,
): RecoveryFormState | null {
  try {
    assertTrustedMutation({
      origin: input.origin,
      expectedOrigin: deps.expectedOrigin,
      csrfToken: input.csrfToken,
      csrfSecret: deps.csrfSecret,
      now: deps.now,
    });
    return null;
  } catch (error) {
    return recoveryRejected(error, operation);
  }
}

export async function executeForgotPassword(
  input: { email: string; csrfToken: unknown; origin: string | null },
  deps: RecoveryDeps & { requestReset(email: string): Promise<void> },
): Promise<RecoveryFormState> {
  const email = input.email.trim();
  const emailError = validateEmailValue(email);
  if (emailError)
    return { status: "error", message: emailError, field: "email" };
  const rejected = guardRecovery(input, deps, "forgot-password");
  if (rejected) return rejected;
  try {
    await deps.requestReset(email);
  } catch (error) {
    return recoveryRejected(error, "forgot-password");
  }
  return {
    status: "success",
    message:
      "اگه حسابی با این ایمیل وجود داشته باشه، لینک بازیابی رمز براش فرستاده شد. صندوق ورودی و پوشه‌ی اسپم رو چک کن.",
  };
}

export async function executeResendVerification(
  input: { email: string; csrfToken: unknown; origin: string | null },
  deps: RecoveryDeps & { resendVerification(email: string): Promise<void> },
): Promise<RecoveryFormState> {
  const email = input.email.trim();
  const emailError = validateEmailValue(email);
  if (emailError)
    return { status: "error", message: emailError, field: "email" };
  const rejected = guardRecovery(input, deps, "resend-verification");
  if (rejected) return rejected;
  try {
    await deps.resendVerification(email);
  } catch (error) {
    return recoveryRejected(error, "resend-verification");
  }
  return {
    status: "success",
    message:
      "اگه حسابی با این ایمیل و تأییدنشده وجود داشته باشه، لینک تأیید تازه براش فرستاده شد. صندوق ورودی و پوشه‌ی اسپم رو چک کن.",
  };
}

export async function executeVerifyEmail(
  input: { token: string; csrfToken: unknown; origin: string | null },
  deps: RecoveryDeps & { verifyEmail(token: string): Promise<void> },
): Promise<RecoveryFormState> {
  if (!TOKEN_PATTERN.test(input.token))
    return {
      status: "error",
      message: recoveryFailureMessage("invalid-credentials", "verify-email"),
    };
  const rejected = guardRecovery(input, deps, "verify-email");
  if (rejected) return rejected;
  try {
    await deps.verifyEmail(input.token);
  } catch (error) {
    return recoveryRejected(error, "verify-email");
  }
  return {
    status: "success",
    message: "ایمیلت تأیید شد. حالا می‌تونی وارد حسابت بشی.",
  };
}

export async function executeResetPassword(
  input: {
    token: string;
    password: string;
    confirmPassword: string;
    csrfToken: unknown;
    origin: string | null;
  },
  deps: RecoveryDeps & {
    resetPassword(token: string, newPassword: string): Promise<void>;
  },
): Promise<RecoveryFormState> {
  if (!TOKEN_PATTERN.test(input.token))
    return {
      status: "error",
      message: recoveryFailureMessage("invalid-credentials", "reset-password"),
    };
  const passwords = validateRegistrationPasswords(
    input.password,
    input.confirmPassword,
  );
  if (passwords.password || passwords.confirmPassword)
    return {
      status: "error",
      message: passwords.password || passwords.confirmPassword,
      field: passwords.password ? "password" : "confirmPassword",
    };
  const rejected = guardRecovery(input, deps, "reset-password");
  if (rejected) return rejected;
  try {
    await deps.resetPassword(input.token, input.password);
  } catch (error) {
    return recoveryRejected(error, "reset-password");
  }
  return {
    status: "success",
    message:
      "رمز عبورت عوض شد و همه‌ی نشست‌های قبلی بسته شدن. با رمز تازه وارد شو.",
  };
}
