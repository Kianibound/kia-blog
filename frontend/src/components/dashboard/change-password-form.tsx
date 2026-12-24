"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { profileMessages as copy } from "@/i18n/messages/profile.fa";
import { validateRegistrationPasswords } from "@/lib/registration-validation";
import { changePasswordAction } from "@/app/dashboard/profile-actions";

/**
 * Change-password form in the profile tab, for every role. Result
 * and errors render under this same form — never a browser alert,
 * never a page-level notification. OAuth-only accounts (no password
 * on the account) get guidance plus the email-link path to set one
 * instead of a form whose current-password check can never pass.
 * On success the backend has revoked every other session; this
 * session stays signed in.
 */
export function ChangePasswordForm({
  csrfToken,
  hasPassword,
}: {
  csrfToken: string;
  hasPassword: boolean;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<
    { kind: "success" | "error"; message: string } | null
  >(null);
  const [fieldErrors, setFieldErrors] = useState({
    current: "",
    next: "",
    confirm: "",
  });

  if (!hasPassword) {
    return (
      <section aria-labelledby="change-password-title" className="space-y-3">
        <h3 id="change-password-title" className="text-base font-extrabold">
          {copy.changePasswordTitle}
        </h3>
        <p className="text-sm text-muted-foreground">{copy.oauthOnlyPassword}</p>
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <KeyRound aria-hidden="true" className="size-[18px]" strokeWidth={2} />
          {copy.setPasswordByEmail}
        </Link>
      </section>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const checked = validateRegistrationPasswords(next, confirm);
    const errors = {
      current: current ? "" : copy.changePasswordWrongCurrent,
      next: checked.password,
      confirm: checked.confirmPassword,
    };
    setFieldErrors(errors);
    if (errors.current || errors.next || errors.confirm) {
      document
        .getElementById(
          errors.current
            ? "profile-current-password"
            : errors.next
              ? "profile-new-password"
              : "profile-confirm-password",
        )
        ?.focus();
      return;
    }
    if (next === current) {
      setResult({ kind: "error", message: copy.changePasswordSame });
      return;
    }
    setPending(true);
    setResult(null);
    try {
      const outcome = await changePasswordAction(current, next, csrfToken);
      if (outcome.state === "success") {
        setCurrent("");
        setNext("");
        setConfirm("");
        setResult({ kind: "success", message: copy.changePasswordSaved });
      } else {
        setResult({
          kind: "error",
          message:
            outcome.state === "wrong-current"
              ? copy.changePasswordWrongCurrent
              : outcome.state === "same-password"
                ? copy.changePasswordSame
                : outcome.state === "rate-limited"
                  ? copy.changePasswordRateLimited
                  : outcome.state === "csrf"
                    ? copy.csrf
                    : copy.changePasswordFailed,
        });
      }
    } catch {
      setResult({ kind: "error", message: copy.changePasswordFailed });
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="change-password-title" className="space-y-3">
      <h3 id="change-password-title" className="text-base font-extrabold">
        {copy.changePasswordTitle}
      </h3>
      <form noValidate onSubmit={onSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={copy.currentPasswordLabel} htmlFor="profile-current-password">
            <PasswordInput
              id="profile-current-password"
              autoComplete="current-password"
              value={current}
              disabled={pending}
              aria-invalid={!!fieldErrors.current}
              aria-describedby={fieldErrors.current ? "current-password-error" : undefined}
              onChange={(event) => {
                setCurrent(event.target.value);
                if (fieldErrors.current)
                  setFieldErrors((value) => ({ ...value, current: "" }));
              }}
            />
            <p id="current-password-error" className="text-sm text-destructive">
              {fieldErrors.current}
            </p>
          </Field>
          <Field label={copy.newPasswordLabel} htmlFor="profile-new-password">
            <PasswordInput
              id="profile-new-password"
              autoComplete="new-password"
              value={next}
              disabled={pending}
              aria-invalid={!!fieldErrors.next}
              aria-describedby={fieldErrors.next ? "new-password-error" : "new-password-hint"}
              onChange={(event) => {
                const value = event.target.value;
                setNext(value);
                if (fieldErrors.next || fieldErrors.confirm) {
                  const checked = validateRegistrationPasswords(value, confirm);
                  setFieldErrors((currentErrors) => ({
                    ...currentErrors,
                    next: fieldErrors.next ? checked.password : currentErrors.next,
                    confirm: fieldErrors.confirm
                      ? checked.confirmPassword
                      : currentErrors.confirm,
                  }));
                }
              }}
            />
            <p id="new-password-error" className="text-sm text-destructive">
              {fieldErrors.next}
            </p>
          </Field>
          <Field label={copy.confirmPasswordLabel} htmlFor="profile-confirm-password">
            <PasswordInput
              id="profile-confirm-password"
              autoComplete="new-password"
              value={confirm}
              disabled={pending}
              aria-invalid={!!fieldErrors.confirm}
              aria-describedby={fieldErrors.confirm ? "confirm-password-error" : undefined}
              onChange={(event) => {
                const value = event.target.value;
                setConfirm(value);
                if (fieldErrors.confirm)
                  setFieldErrors((currentErrors) => ({
                    ...currentErrors,
                    confirm: validateRegistrationPasswords(next, value)
                      .confirmPassword,
                  }));
              }}
            />
            <p id="confirm-password-error" aria-live="polite" className="text-sm text-destructive">
              {fieldErrors.confirm}
            </p>
          </Field>
        </div>
        <p id="new-password-hint" className="text-sm text-muted-foreground">
          {copy.newPasswordHint}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="md" loading={pending} disabled={pending}>
            <KeyRound aria-hidden="true" strokeWidth={2} />
            {pending ? copy.changePasswordSaving : copy.changePasswordSave}
          </Button>
          <Link
            href="/forgot-password"
            className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            {copy.forgotPassword}
          </Link>
        </div>
        <div aria-live="polite" aria-atomic="true">
          {result?.kind === "success" && (
            <p role="status" className="nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm">
              {result.message}
            </p>
          )}
          {result?.kind === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {result.message}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
