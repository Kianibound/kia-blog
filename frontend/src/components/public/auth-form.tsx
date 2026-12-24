"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { OAuthButtons } from "./oauth-buttons";
import {
  PENDING_VERIFICATION_EMAIL_KEY,
  RegisteredNotice,
} from "./registered-notice";
import type { RecoveryFormState } from "@/lib/auth/form-state";
import {
  initialAuthFormState,
  validateEmailValue,
  type AuthFormState,
} from "@/lib/auth/form-state";
import {
  validatePasswordCharacters,
  validateRegistrationPasswords,
} from "@/lib/registration-validation";

type AuthAction = (
  state: AuthFormState,
  formData: FormData,
) => Promise<AuthFormState>;

type Props = {
  mode: "login" | "register";
  action: AuthAction;
  csrfToken: string;
  next?: string;
  notice?: string;
  /** Landed from a successful registration: persistent verify panel. */
  registeredNotice?: boolean;
  loggedOutLanding?: boolean;
  resendVerificationAction?: (
    state: RecoveryFormState,
    formData: FormData,
  ) => Promise<RecoveryFormState>;
  available?: boolean;
  /** Dedicated admin login page: no OAuth, no register/forgot links. */
  admin?: boolean;
};

export function AuthForm({
  mode,
  action,
  csrfToken,
  next = "/",
  notice,
  registeredNotice = false,
  loggedOutLanding = false,
  resendVerificationAction,
  available = true,
  admin = false,
}: Props) {
  const registration = mode === "register";
  const title = registration ? "ثبت‌نام" : admin ? "ورود ادمین" : "ورود";
  const [state, formAction, pending] = useActionState(
    action,
    initialAuthFormState,
  );
  const [errors, setErrors] = useState({
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [passwordValue, setPasswordValue] = useState("");
  const [confirmValue, setConfirmValue] = useState("");
  const liveMismatch =
    registration &&
    passwordValue !== "" &&
    confirmValue !== "" &&
    passwordValue !== confirmValue;
  // A server field error describes the value that was submitted, not
  // the value now being typed: once the reader edits that field the
  // stale message is dismissed and live validation below takes over.
  // (Before this, errors were only recomputed on submit, so a
  // password-policy error stayed on screen even after every rule was
  // satisfied — while registration itself succeeded.)
  const [dismissedServerState, setDismissedServerState] =
    useState<AuthFormState | null>(null);
  const serverField =
    state.status === "error" && dismissedServerState !== state
      ? state.field
      : undefined;
  const emailError =
    errors.email || (serverField === "email" ? state.message : "");
  const passwordError =
    errors.password || (serverField === "password" ? state.message : "");
  const confirmPasswordError =
    errors.confirmPassword ||
    (serverField === "confirmPassword" ? state.message : "") ||
    (liveMismatch ? "رمزها با هم یکی نیستن." : "");

  // The landing notice (loggedOut / logout error / oauth error)
  // arrives in the query string and is latched in state: stripping
  // the params below makes the Next router re-render this page
  // from the server without them, and a prop-driven notice would
  // vanish in under a second (the registered-notice bug). The
  // registered case itself is the persistent RegisteredNotice
  // panel, which owns its own visibility and param stripping.
  const [latchedNotice] = useState(notice);
  useEffect(() => {
    if (!latchedNotice) return;
    const url = new URL(window.location.href);
    const landingParams = ["registered", "loggedOut", "logout", "error", "reason"];
    if (!landingParams.some((name) => url.searchParams.has(name))) return;
    landingParams.forEach((name) => url.searchParams.delete(name));
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [latchedNotice]);

  useEffect(() => {
    const field = state.status === "error" ? state.field : undefined;
    if (!field) return;
    const id =
      field === "email"
        ? "auth-email"
        : field === "password"
          ? "auth-password"
          : "auth-confirm-password";
    document.getElementById(id)?.focus();
  }, [state]);

  // Live revalidation, but only for a field whose error is already
  // on screen: typing in a fresh form stays quiet, while fixing a
  // shown error updates/clears it on the very keystroke that
  // satisfies the rule.
  function onEmailChange(value: string) {
    if (serverField === "email") setDismissedServerState(state);
    if (emailError)
      setErrors((current) => ({ ...current, email: validateEmailValue(value) }));
  }

  function onPasswordChange(value: string) {
    setPasswordValue(value);
    if (serverField === "password" || serverField === "confirmPassword")
      setDismissedServerState(state);
    if (passwordError || confirmPasswordError) {
      const checked = registration
        ? validateRegistrationPasswords(value, confirmValue)
        : { password: validatePasswordCharacters(value), confirmPassword: "" };
      setErrors((current) => ({
        ...current,
        password: passwordError ? checked.password : current.password,
        confirmPassword: confirmPasswordError
          ? checked.confirmPassword
          : current.confirmPassword,
      }));
    }
  }

  function onConfirmChange(value: string) {
    setConfirmValue(value);
    if (serverField === "confirmPassword") setDismissedServerState(state);
    if (confirmPasswordError)
      setErrors((current) => ({
        ...current,
        confirmPassword: validateRegistrationPasswords(passwordValue, value)
          .confirmPassword,
      }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");
    const nextErrors = {
      email: validateEmailValue(email),
      ...(registration
        ? validateRegistrationPasswords(password, confirmPassword)
        : { password: validatePasswordCharacters(password), confirmPassword: "" }),
    };
    setErrors(nextErrors);
    if (
      !nextErrors.email &&
      !nextErrors.password &&
      !nextErrors.confirmPassword
    ) {
      try {
        if (registration) {
          // So the post-registration panel can show where the
          // verification link went and resend without re-typing.
          // Only the email, only this tab, cleared on close/login.
          window.sessionStorage.setItem(
            PENDING_VERIFICATION_EMAIL_KEY,
            email,
          );
        }
        // Login submit deliberately does NOT clear the reminder:
        // a wrong password must not make the panel vanish. It is
        // cleared on logout, on successful verification, and by
        // its own close button; a signed-in reader never reaches
        // this page (server redirect), so it cannot nag them.
      } catch {
        // Panel still works; it just asks for the email again.
      }
    }
    if (
      nextErrors.email ||
      nextErrors.password ||
      nextErrors.confirmPassword
    ) {
      event.preventDefault();
      const selector = nextErrors.email
        ? "#auth-email"
        : nextErrors.password
          ? "#auth-password"
          : "#auth-confirm-password";
      event.currentTarget.querySelector<HTMLInputElement>(selector)?.focus();
    }
  }

  return (
    <Card className="mx-auto w-full max-w-xl">
      <div className="space-y-4 p-5 sm:p-6">
        <h1 className="text-center text-xl font-black sm:text-2xl">{title}</h1>
        {registration ? (
          <p className="text-center text-sm text-muted-foreground">یه حساب بساز تا بتونی مقاله بنویسی و نظر بدی.</p>
        ) : admin ? (
          <p className="text-center text-sm text-muted-foreground">این صفحه فقط برای ورود ادمینه.</p>
        ) : (
          <p className="text-center text-sm text-muted-foreground">خوش برگشتی! برای ادامه وارد حسابت شو.</p>
        )}

        {latchedNotice && (
          <p role="status" className="rounded-surface bg-secondary px-4 py-3 text-sm">
            {latchedNotice}
          </p>
        )}

        {!admin && mode === "login" && resendVerificationAction && (
          <RegisteredNotice
            justRegistered={registeredNotice}
            loggedOutLanding={loggedOutLanding}
            csrfToken={csrfToken}
            resendAction={resendVerificationAction}
          />
        )}

        {!available && (
          <p role="alert" className="text-sm text-destructive">
            فرم امن در حال حاضر در دسترس نیست. تنظیمات سرور را بررسی کنید.
          </p>
        )}

        {!admin && (
          <>
            <OAuthButtons mode={mode} next={next} />
            <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
              <span className="h-px flex-1 bg-border" />
              {registration ? "یا با ایمیل ثبت‌نام کن" : "یا با ایمیل وارد شو"}
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}

        <form
          noValidate
          action={formAction}
          onSubmit={onSubmit}
          className="grid gap-3 sm:grid-cols-2"
        >
          <input type="hidden" name="csrfToken" value={csrfToken} />
          <input type="hidden" name="next" value={next} />

          {registration && (
            <Field label="نام" htmlFor="auth-name">
              <Input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="مثلاً کیان"
                className="min-h-11"
              />
            </Field>
          )}

          <Field label="ایمیل" htmlFor="auth-email">
            <Input
              id="auth-email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder="you@example.com"
              className="min-h-11"
              onChange={(event) => onEmailChange(event.target.value)}
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "email-error" : undefined}
            />
            <p id="email-error" className="text-sm text-destructive">
              {emailError}
            </p>
          </Field>

          <Field label="رمز عبور" htmlFor="auth-password">
            <PasswordInput
              id="auth-password"
              name="password"
              autoComplete={registration ? "new-password" : "current-password"}
              placeholder="••••••••"
              className="min-h-11"
              aria-invalid={!!passwordError}
              onChange={(event) => onPasswordChange(event.target.value)}
              aria-describedby={
                passwordError
                  ? "password-error"
                  : registration
                    ? "password-hint"
                    : undefined
              }
            />
            {registration && (
              <p id="password-hint" className="text-sm text-muted-foreground">
                دست‌کم ۸ نویسه، شامل حرف انگلیسی، رقم انگلیسی و نماد؛ بدون فاصله
                یا نویسهٔ فارسی و غیرانگلیسی.
              </p>
            )}
            <p id="password-error" className="text-sm text-destructive">
              {passwordError}
            </p>
          </Field>

          {!registration && !admin && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              <Link
                href="/forgot-password"
                className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
              >
                رمز عبور رو فراموش کردی؟
              </Link>
            </p>
          )}

          {registration && (
            <Field
              label={
                <>
                  تکرار رمز عبور{" "}
                  <span className="font-normal text-muted-foreground">— یه بار دیگه بنویس</span>
                </>
              }
              htmlFor="auth-confirm-password"
            >
              <PasswordInput
                id="auth-confirm-password"
                name="confirmPassword"
                autoComplete="new-password"
                placeholder="••••••••"
                className="min-h-11"
                aria-invalid={!!confirmPasswordError}
                onChange={(event) => onConfirmChange(event.target.value)}
                aria-describedby={
                  confirmPasswordError
                    ? "confirm-password-error"
                    : undefined
                }
              />
              <p id="confirm-password-error" aria-live="polite" className="text-sm text-destructive">
                {confirmPasswordError}
              </p>
            </Field>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full sm:col-span-2"
            disabled={!available || pending}
          >
            {pending
              ? registration
                ? "در حال ثبت‌نام…"
                : "در حال ورود…"
              : registration
                ? "ساخت حساب"
                : "ورود"}
          </Button>
        </form>

        <div className="min-h-11" aria-live="polite" aria-atomic="true">
          {state.status === "error" && !state.field && (
            <p role="alert" className="text-destructive">
              {state.message}
            </p>
          )}
        </div>

        {!admin && (
        <p className="text-center text-sm text-muted-foreground">
          {registration ? "قبلاً حساب ساختی؟ " : "هنوز حساب نداری؟ "}
          <Link
            href={next && next !== "/" ? `${registration ? "/login" : "/register"}?next=${encodeURIComponent(next)}` : registration ? "/login" : "/register"}
            className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            {registration ? "وارد شو" : "ثبت‌نام کن"}
          </Link>
        </p>
        )}
      </div>
    </Card>
  );
}
