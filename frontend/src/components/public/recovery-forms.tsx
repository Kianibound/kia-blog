"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import {
  initialRecoveryFormState,
  validateEmailValue,
  type RecoveryFormState,
} from "@/lib/auth/form-state";
import { validateRegistrationPasswords } from "@/lib/registration-validation";
import { clearPendingVerification } from "./registered-notice";

type RecoveryAction = (
  state: RecoveryFormState,
  formData: FormData,
) => Promise<RecoveryFormState>;

/**
 * Email verification / password reset forms. Progress and result
 * render under the same form (aria-live status region with reserved
 * height, so nothing jumps) — never a browser alert and never a
 * page-level notification.
 */
function FormStatus({
  state,
  pending,
  pendingText,
}: {
  state: RecoveryFormState;
  pending: boolean;
  pendingText: string;
}) {
  return (
    <div className="min-h-12" aria-live="polite" aria-atomic="true">
      {pending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {pendingText}
        </p>
      ) : state.status === "success" ? (
        <p
          role="status"
          className="rounded-surface bg-secondary p-4 text-sm"
        >
          {state.message}
        </p>
      ) : state.status === "error" && !state.field ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

function Shell({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="mx-auto w-full max-w-md">
      <div className="space-y-6 p-7">
        <h1 className="text-center text-2xl font-black">{title}</h1>
        <p className="text-center text-sm text-muted-foreground">{intro}</p>
        {children}
      </div>
    </Card>
  );
}

function EmailForm({
  title,
  intro,
  action,
  csrfToken,
  submitLabel,
  pendingLabel,
  pendingText,
  footer,
}: {
  title: string;
  intro: string;
  action: RecoveryAction;
  csrfToken: string;
  submitLabel: string;
  pendingLabel: string;
  pendingText: string;
  footer: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    initialRecoveryFormState,
  );
  const [emailError, setEmailError] = useState("");
  const shownEmailError =
    emailError ||
    (state.status === "error" && state.field === "email" ? state.message : "");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    const error = validateEmailValue(email);
    setEmailError(error);
    if (error) {
      event.preventDefault();
      event.currentTarget
        .querySelector<HTMLInputElement>("#recovery-email")
        ?.focus();
    }
  }

  return (
    <Shell title={title} intro={intro}>
      <form noValidate action={formAction} onSubmit={onSubmit} className="space-y-4">
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <Field label="ایمیل" htmlFor="recovery-email">
          <Input
            id="recovery-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder="you@example.com"
            className="min-h-12"
            aria-invalid={!!shownEmailError}
            aria-describedby={shownEmailError ? "recovery-email-error" : undefined}
            onChange={(event) => {
              if (shownEmailError)
                setEmailError(validateEmailValue(event.target.value));
            }}
          />
          <p id="recovery-email-error" className="text-sm text-destructive">
            {shownEmailError}
          </p>
        </Field>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending || !csrfToken}
        >
          {pending ? pendingLabel : submitLabel}
        </Button>
        <FormStatus state={state} pending={pending} pendingText={pendingText} />
        {state.status === "success" && (
          <p className="text-sm text-muted-foreground">
            اگه ایمیل نیامد، پوشه‌ی spam رو هم چک کن.
          </p>
        )}
      </form>
      {footer}
    </Shell>
  );
}

const loginLink = (
  <p className="text-center text-sm text-muted-foreground">
    یادت اومد؟{" "}
    <Link
      href="/login"
      className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
    >
      وارد شو
    </Link>
  </p>
);

export function ForgotPasswordForm({
  action,
  csrfToken,
}: {
  action: RecoveryAction;
  csrfToken: string;
}) {
  return (
    <EmailForm
      title="بازیابی رمز عبور"
      intro="ایمیلت رو بنویس تا لینک ساختن رمز تازه رو برات بفرستیم."
      action={action}
      csrfToken={csrfToken}
      submitLabel="فرستادن لینک بازیابی"
      pendingLabel="در حال فرستادن…"
      pendingText="در حال فرستادن لینک بازیابی…"
      footer={loginLink}
    />
  );
}

export function ResendVerificationForm({
  action,
  csrfToken,
}: {
  action: RecoveryAction;
  csrfToken: string;
}) {
  return (
    <EmailForm
      title="تأیید ایمیل"
      intro="ایمیلت رو بنویس تا لینک تأیید تازه برات بفرستیم."
      action={action}
      csrfToken={csrfToken}
      submitLabel="فرستادن لینک تأیید"
      pendingLabel="در حال فرستادن…"
      pendingText="در حال فرستادن لینک تأیید…"
      footer={loginLink}
    />
  );
}

export function VerifyEmailForm({
  action,
  csrfToken,
  token,
}: {
  action: RecoveryAction;
  csrfToken: string;
  token: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    initialRecoveryFormState,
  );
  const done = state.status === "success";

  useEffect(() => {
    if (!done) return;
    // Verified: the login-page reminder has done its job.
    clearPendingVerification();
  }, [done]);

  return (
    <Shell
      title="تأیید ایمیل"
      intro="برای کامل شدن تأیید ایمیل، دکمه‌ی زیر رو بزن."
    >
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <input type="hidden" name="token" value={token} />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending || done || !csrfToken}
        >
          {pending ? "در حال تأیید…" : done ? "تأیید شد" : "تأیید ایمیل"}
        </Button>
        <FormStatus
          state={state}
          pending={pending}
          pendingText="در حال تأیید ایمیل…"
        />
      </form>
      {done ? (
        loginLink
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          لینک کار نکرد؟{" "}
          <Link
            href="/verify-email"
            className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            لینک تازه بخواه
          </Link>
        </p>
      )}
    </Shell>
  );
}

export function ResetPasswordForm({
  action,
  csrfToken,
  token,
}: {
  action: RecoveryAction;
  csrfToken: string;
  token: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    initialRecoveryFormState,
  );
  const [errors, setErrors] = useState({ password: "", confirmPassword: "" });
  const [passwordValue, setPasswordValue] = useState("");
  const [confirmValue, setConfirmValue] = useState("");
  const done = state.status === "success";

  const passwordError =
    errors.password ||
    (state.status === "error" && state.field === "password"
      ? state.message
      : "");
  const confirmError =
    errors.confirmPassword ||
    (state.status === "error" && state.field === "confirmPassword"
      ? state.message
      : "");

  function revalidate(password: string, confirm: string) {
    if (passwordError || confirmError)
      setErrors(validateRegistrationPasswords(password, confirm));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const next = validateRegistrationPasswords(
      String(data.get("password") ?? ""),
      String(data.get("confirmPassword") ?? ""),
    );
    setErrors(next);
    if (next.password || next.confirmPassword) {
      event.preventDefault();
      event.currentTarget
        .querySelector<HTMLInputElement>(
          next.password ? "#reset-password" : "#reset-confirm-password",
        )
        ?.focus();
    }
  }

  return (
    <Shell title="رمز تازه" intro="یه رمز تازه برای حسابت انتخاب کن.">
      <form noValidate action={formAction} onSubmit={onSubmit} className="space-y-4">
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <input type="hidden" name="token" value={token} />
        <Field label="رمز عبور تازه" htmlFor="reset-password">
          <PasswordInput
            id="reset-password"
            name="password"
            autoComplete="new-password"
            placeholder="••••••••"
            className="min-h-12"
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? "reset-password-error" : "reset-password-hint"}
            onChange={(event) => {
              setPasswordValue(event.target.value);
              revalidate(event.target.value, confirmValue);
            }}
          />
          <p id="reset-password-hint" className="text-sm text-muted-foreground">
            دست‌کم ۸ نویسه، شامل حرف انگلیسی، رقم انگلیسی و نماد؛ بدون فاصله
            یا نویسهٔ فارسی و غیرانگلیسی.
          </p>
          <p id="reset-password-error" className="text-sm text-destructive">
            {passwordError}
          </p>
        </Field>
        <Field label="تکرار رمز عبور تازه" htmlFor="reset-confirm-password">
          <PasswordInput
            id="reset-confirm-password"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="••••••••"
            className="min-h-12"
            aria-invalid={!!confirmError}
            aria-describedby={confirmError ? "reset-confirm-error" : undefined}
            onChange={(event) => {
              setConfirmValue(event.target.value);
              revalidate(passwordValue, event.target.value);
            }}
          />
          <p id="reset-confirm-error" aria-live="polite" className="text-sm text-destructive">
            {confirmError}
          </p>
        </Field>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending || done || !csrfToken}
        >
          {pending ? "در حال ذخیره…" : done ? "ذخیره شد" : "ذخیره‌ی رمز تازه"}
        </Button>
        <FormStatus
          state={state}
          pending={pending}
          pendingText="در حال ذخیره‌ی رمز تازه…"
        />
      </form>
      {done ? (
        loginLink
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          لینک کار نکرد؟{" "}
          <Link
            href="/forgot-password"
            className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            دوباره درخواست بده
          </Link>
        </p>
      )}
    </Shell>
  );
}
