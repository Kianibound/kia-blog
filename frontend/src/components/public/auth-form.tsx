"use client";

import Link from "next/link";
import { Suspense, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "@/components/ui/toast";
import { oauthMessages } from "@/i18n/messages/oauth.fa";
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

/** One-off toasts for redirects that land back on the login page. */
function AuthToasts() {
  const params = useSearchParams();
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    if (params.get("registered") === "1") {
      shown.current = true;
      toast("حسابت ساخته شد. لینک تأیید ایمیل برات فرستاده شد؛ خوش اومدی!");
    } else if (params.get("loggedOut") === "1") {
      shown.current = true;
      toast("از حسابت خارج شدی.");
    }
  }, [params]);
  return null;
}

type Props = {
  mode: "login" | "register";
  action: AuthAction;
  csrfToken: string;
  next?: string;
  notice?: string;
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
    <Card className="mx-auto w-full max-w-md">
      <Suspense>
        <AuthToasts />
      </Suspense>
      <div className="space-y-6 p-7">
        <h1 className="text-center text-2xl font-black">{title}</h1>
        {registration ? (
          <p className="text-center text-sm text-muted-foreground">یه حساب بساز تا بتونی مقاله بنویسی و نظر بدی.</p>
        ) : admin ? (
          <p className="text-center text-sm text-muted-foreground">این صفحه فقط برای ورود ادمینه.</p>
        ) : (
          <p className="text-center text-sm text-muted-foreground">خوش برگشتی! برای ادامه وارد حسابت شو.</p>
        )}

        {notice && (
          <p role="status" className="rounded-surface bg-secondary p-4 text-sm">
            {notice}
          </p>
        )}

        {!available && (
          <p role="alert" className="text-sm text-destructive">
            فرم امن در حال حاضر در دسترس نیست. تنظیمات سرور را بررسی کنید.
          </p>
        )}

        <form
          noValidate
          action={formAction}
          onSubmit={onSubmit}
          className="space-y-4"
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
                className="min-h-12"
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
              className="min-h-12"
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
              className="min-h-12"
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
            <p className="text-sm text-muted-foreground">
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
                  <span className="font-normal text-muted-foreground">— برای تأیید، رمز رو یه بار دیگه بنویس</span>
                </>
              }
              htmlFor="auth-confirm-password"
            >
              <PasswordInput
                id="auth-confirm-password"
                name="confirmPassword"
                autoComplete="new-password"
                placeholder="••••••••"
                className="min-h-12"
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
            className="w-full"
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

        {!admin && (
          <>
        <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          {registration ? "یا ثبت‌نام با" : "یا ورود با"}
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="flex flex-col gap-2.5">
          <Link
            href={next && next !== "/" ? `/auth/google?next=${encodeURIComponent(next)}` : "/auth/google"}
            className="inline-flex min-h-10.5 items-center justify-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {oauthMessages.providers.google}
          </Link>
          <Link
            href={next && next !== "/" ? `/auth/github?next=${encodeURIComponent(next)}` : "/auth/github"}
            className="inline-flex min-h-10.5 items-center justify-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {oauthMessages.providers.github}
          </Link>
        </div>
        <p className="text-center text-sm text-muted-foreground">{oauthMessages.help}</p>
          </>
        )}

        <div className="min-h-12" aria-live="polite" aria-atomic="true">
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
