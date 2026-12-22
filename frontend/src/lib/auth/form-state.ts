export type AuthField = "email" | "password" | "confirmPassword";

export type AuthFormState = {
  status: "idle" | "error";
  message: string;
  field?: AuthField;
};

export const initialAuthFormState: AuthFormState = {
  status: "idle",
  message: "",
};

/** Bookmark auth modal: same form state, plus a success marker the
 *  modal uses to close and finish the pending bookmark in place. */
export type ModalAuthFormState =
  | AuthFormState
  | { status: "success"; message: string };

export function validateEmailValue(value: unknown): string {
  const email = typeof value === "string" ? value.trim() : "";
  if (!email) return "ایمیل را وارد کنید.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? ""
    : "یک ایمیل معتبر وارد کنید.";
}

export function authFailureMessage(
  kind:
    | "admin-portal-required"
    | "invalid-credentials"
    | "duplicate-email"
    | "rate-limit"
    | "validation"
    | "unavailable"
    | "uncertain"
    | "protocol",
  operation: "login" | "register",
): string {
  switch (kind) {
    case "admin-portal-required":
      return "این حساب ادمینه و از این صفحه وارد نمی‌شه. از صفحه‌ی اختصاصی ورود ادمین وارد شو.";
    case "invalid-credentials":
      return "ایمیل یا گذرواژه نادرست است.";
    case "duplicate-email":
      return "حسابی با این ایمیل از قبل وجود دارد. وارد شوید.";
    case "rate-limit":
      return "تلاش‌های بیش از حد. کمی بعد دوباره امتحان کنید.";
    case "validation":
      return "اطلاعات واردشده معتبر نیست. فیلدها را بازبینی کنید.";
    case "uncertain":
      return operation === "register"
        ? "نتیجهٔ ثبت‌نام مشخص نیست. پیش از تلاش دوباره، با ورود به حساب وضعیت را بررسی کنید."
        : "پاسخ سرور دریافت نشد. وضعیت ورود مشخص نیست؛ دوباره تلاش کنید.";
    case "unavailable":
      return "سرویس ورود در حال حاضر در دسترس نیست. دوباره تلاش کنید.";
    case "protocol":
      return "پاسخ نامعتبر از سرور دریافت شد. دوباره تلاش کنید.";
  }
}

/**
 * Email verification / password reset forms. The result — pending,
 * success or error — is shown under the same form; these flows never
 * use browser alerts or page-level notifications.
 */
export type RecoveryFormState = {
  status: "idle" | "error" | "success";
  message: string;
  field?: AuthField;
};

export const initialRecoveryFormState: RecoveryFormState = {
  status: "idle",
  message: "",
};

export type RecoveryOperation =
  | "forgot-password"
  | "reset-password"
  | "verify-email"
  | "resend-verification";

export function recoveryFailureMessage(
  kind:
    | "admin-portal-required"
    | "invalid-credentials"
    | "duplicate-email"
    | "rate-limit"
    | "validation"
    | "unavailable"
    | "uncertain"
    | "protocol",
  operation: RecoveryOperation,
): string {
  switch (kind) {
    case "invalid-credentials":
      return operation === "verify-email"
        ? "این لینک تأیید معتبر نیست یا منقضی شده. یک لینک تازه بخواه."
        : "این لینک بازیابی معتبر نیست یا منقضی شده. دوباره درخواست بده.";
    case "rate-limit":
      return "تلاش‌های بیش از حد. کمی بعد دوباره امتحان کن.";
    case "validation":
      return "اطلاعات واردشده معتبر نیست. فیلدها رو بازبینی کن.";
    case "uncertain":
      return "پاسخ سرور دریافت نشد و نتیجه مشخص نیست. کمی بعد دوباره تلاش کن.";
    default:
      return "سرویس در حال حاضر در دسترس نیست. دوباره تلاش کن.";
  }
}
