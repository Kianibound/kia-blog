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
 *
 * After a successful forgot/resend submit the form leaves input
 * state entirely and becomes a message panel: the email can no
 * longer be edited or sprayed at other addresses, resend goes only
 * to the same address behind a cooldown, and the wording stays
 * generic so account existence is never revealed. The deliberate
 * «ایمیل اشتباه بود؟» button returns to the form — safe because the
 * backend rate-limits and answers generically either way.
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
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="mx-auto w-full max-w-md">
      <div className="space-y-6 p-7">
        <h1 className="text-center text-2xl font-black">{title}</h1>
        {intro ? (
          <p className="text-center text-sm text-muted-foreground">{intro}</p>
        ) : null}
        {children}
      </div>
    </Card>
  );
}

/** Terminal success state: form is gone, one clear message and the
 *  way back to login. Used after reset-password and verify-email. */
function SuccessPanel({
  heading,
  text,
}: {
  heading: string;
  text: string;
}) {
  return (
    <div role="status" className="space-y-5 text-center">
      <span
        aria-hidden="true"
        className="mx-auto grid size-16 place-items-center rounded-full bg-brand/15 text-3xl font-black text-brand"
      >
        ✓
      </span>
      <p className="text-xl font-black">{heading}</p>
      <p className="text-sm leading-8 text-muted-foreground">{text}</p>
      <Link
        href="/login"
        className="inline-flex min-h-12 w-full items-center justify-center rounded-[12px] bg-brand px-6 text-base font-bold text-brand-foreground shadow-control transition-colors hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        رفتن به صفحه‌ی ورود
      </Link>
    </div>
  );
}

const backToLoginLink = (
  <p className="text-center text-sm text-muted-foreground">
    <Link
      href="/login"
      className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
    >
      برگشت به صفحه‌ی ورود
    </Link>
  </p>
);

const RESEND_COOLDOWN_SECONDS = 60;

function faDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function EmailForm({
  title,
  intro,
  action,
  csrfToken,
  submitLabel,
  pendingLabel,
  pendingText,
  sentHeading,
  resendLabel,
}: {
  title: string;
  intro: string;
  action: RecoveryAction;
  csrfToken: string;
  submitLabel: string;
  pendingLabel: string;
  pendingText: string;
  sentHeading: string;
  resendLabel: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    initialRecoveryFormState,
  );
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  // Sent panel is derived from the action result (no effect): first
  // success leaves input state; only the deliberate wrong-email
  // button dismisses it back to the form.
  const [dismissed, setDismissed] = useState(false);
  const phase = state.status === "success" && !dismissed ? "sent" : "form";
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  const shownEmailError =
    emailError ||
    (state.status === "error" && state.field === "email" ? state.message : "");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(
      () => setCooldown((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const value = String(new FormData(event.currentTarget).get("email") ?? "");
    const error = validateEmailValue(value);
    setEmailError(error);
    if (!error) {
      setDismissed(false);
      setResent(false);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    }
    if (error) {
      event.preventDefault();
      event.currentTarget
        .querySelector<HTMLInputElement>("#recovery-email")
        ?.focus();
    }
  }

  if (phase === "sent") {
    return (
      <Shell title={title}>
        <div className="space-y-5 text-center">
          <span
            aria-hidden="true"
            className="mx-auto grid size-16 place-items-center rounded-full bg-brand/15 text-3xl font-black text-brand"
          >
            ✉
          </span>
          <p role="status" className="text-xl font-black">
            {sentHeading}
          </p>
          <p className="text-sm leading-8 text-muted-foreground">
            {state.status === "success" && !resent
              ? state.message
              : "اگه حسابی با این ایمیل باشه، لینک براش فرستاده شده."}
          </p>
          <p className="text-sm leading-8 text-muted-foreground">
            ایمیلت رو چک کن؛ اگه نیامد، پوشه‌ی spam رو هم ببین.
          </p>
          <form
            action={formAction}
            onSubmit={() => {
              setResent(true);
              setCooldown(RESEND_COOLDOWN_SECONDS);
            }}
            className="space-y-3"
          >
            <input type="hidden" name="csrfToken" value={csrfToken} />
            <input type="hidden" name="email" value={email} />
            <Button
              type="submit"
              size="lg"
              variant="secondary"
              className="w-full"
              disabled={pending || cooldown > 0 || !csrfToken}
            >
              {pending
                ? pendingLabel
                : cooldown > 0
                  ? `${resendLabel} تا ${faDigits(cooldown)} ثانیه‌ی دیگه`
                  : resendLabel}
            </Button>
            <div aria-live="polite" aria-atomic="true">
              {pending ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {pendingText}
                </p>
              ) : resent && state.status === "success" ? (
                <p role="status" className="text-sm text-muted-foreground">
                  دوباره فرستاده شد.
                </p>
              ) : resent && state.status === "error" ? (
                <p role="alert" className="text-sm text-destructive">
                  {state.message}
                </p>
              ) : null}
            </div>
          </form>
          <button
            type="button"
            onClick={() => {
              setDismissed(true);
              setResent(false);
              setCooldown(0);
            }}
            className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            ایمیل اشتباه بود؟ برگشت به فرم
          </button>
          {backToLoginLink}
        </div>
      </Shell>
    );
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
            value={email}
            aria-invalid={!!shownEmailError}
            aria-describedby={shownEmailError ? "recovery-email-error" : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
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
      </form>
      {backToLoginLink}
    </Shell>
  );
}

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
      sentHeading="لینک بازیابی فرستاده شد"
      resendLabel="ارسال دوباره‌ی لینک بازیابی"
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
      sentHeading="لینک تأیید فرستاده شد"
      resendLabel="ارسال دوباره‌ی لینک تأیید"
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

  if (done) {
    return (
      <Shell title="تأیید ایمیل">
        <SuccessPanel
          heading="ایمیلت تأیید شد"
          text="حالا می‌تونی با ایمیل و رمزت وارد حسابت بشی."
        />
      </Shell>
    );
  }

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
          disabled={pending || !csrfToken}
        >
          {pending ? "در حال تأیید…" : "تأیید ایمیل"}
        </Button>
        <FormStatus
          state={state}
          pending={pending}
          pendingText="در حال تأیید ایمیل…"
        />
      </form>
      <p className="text-center text-sm text-muted-foreground">
        لینک کار نکرد؟{" "}
        <Link
          href="/verify-email"
          className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
        >
          لینک تازه بخواه
        </Link>
      </p>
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

  if (done) {
    return (
      <Shell title="رمز تازه">
        <SuccessPanel
          heading="رمز جدید ساخته شد"
          text="رمز تازه‌ات ذخیره شد و بقیه‌ی نشست‌های حسابت بسته شدن. حالا با رمز تازه وارد شو."
        />
      </Shell>
    );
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
          disabled={pending || !csrfToken}
        >
          {pending ? "در حال ذخیره…" : "ذخیره‌ی رمز تازه"}
        </Button>
        <FormStatus
          state={state}
          pending={pending}
          pendingText="در حال ذخیره‌ی رمز تازه…"
        />
      </form>
      <p className="text-center text-sm text-muted-foreground">
        لینک کار نکرد؟{" "}
        <Link
          href="/forgot-password"
          className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
        >
          دوباره درخواست بده
        </Link>
      </p>
    </Shell>
  );
}
