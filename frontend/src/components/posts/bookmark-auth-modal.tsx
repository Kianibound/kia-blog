"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  bookmarkAuthTokenAction,
  modalLoginAction,
  modalRegisterAction,
} from "@/app/(public)/auth-actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { oauthMessages } from "@/i18n/messages/oauth.fa";
import {
  initialAuthFormState,
  validateEmailValue,
  type ModalAuthFormState,
} from "@/lib/auth/form-state";
import {
  validatePasswordCharacters,
  validateRegistrationPasswords,
} from "@/lib/registration-validation";
import { cn } from "@/lib/utils";

export const PENDING_BOOKMARK_KEY = "kia-pending-bookmark";

/**
 * In-place notebook auth sheet for guest bookmarks: login or register
 * without leaving the page. Compact by design — the whole form fits
 * the viewport with no inner scrolling in either mode. OAuth still
 * leaves for the provider, so the pending bookmark is parked in
 * sessionStorage and completed when the viewer returns signed in.
 */
export function BookmarkAuthModal({
  open,
  postId,
  onOpenChange,
  onAuthenticated,
}: {
  open: boolean;
  postId: string;
  onOpenChange: (open: boolean) => void;
  onAuthenticated: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [token, setToken] = useState("");
  const [errors, setErrors] = useState({
    email: "",
    password: "",
    confirmPassword: "",
  });
  const registration = mode === "register";
  const [loginState, loginFormAction, loginPending] = useActionState(
    modalLoginAction,
    initialAuthFormState as ModalAuthFormState,
  );
  const [registerState, registerFormAction, registerPending] =
    useActionState(
      modalRegisterAction,
      initialAuthFormState as ModalAuthFormState,
    );
  const state = registration ? registerState : loginState;
  const pending = registration ? registerPending : loginPending;
  const handledSuccess = useRef<ModalAuthFormState | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    bookmarkAuthTokenAction()
      .then((value) => {
        if (!cancelled) setToken(value);
      })
      .catch(() => {
        if (!cancelled) setToken("");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (state.status !== "success" || handledSuccess.current === state)
      return;
    handledSuccess.current = state;
    onAuthenticated();
  }, [state, onAuthenticated]);

  const [passwordValue, setPasswordValue] = useState("");
  const [confirmValue, setConfirmValue] = useState("");
  const liveMismatch =
    registration &&
    passwordValue !== "" &&
    confirmValue !== "" &&
    passwordValue !== confirmValue;
  // A server field error describes the submitted value, not the one
  // now being typed: editing that field dismisses the stale message
  // and live validation takes over. (Errors used to be recomputed
  // only on submit, so a password-policy error stayed visible even
  // after every rule was satisfied.)
  const [dismissedServerState, setDismissedServerState] =
    useState<ModalAuthFormState | null>(null);
  const serverField =
    state.status === "error" && dismissedServerState !== state
      ? state.field
      : undefined;
  const emailError =
    errors.email || (serverField === "email" ? state.message : "");
  const passwordError =
    errors.password || (serverField === "password" ? state.message : "");
  const confirmError =
    errors.confirmPassword ||
    (serverField === "confirmPassword" ? state.message : "") ||
    (liveMismatch ? "رمزها با هم یکی نیستن." : "");

  // Live revalidation for a field whose error is already shown:
  // fixing it updates/clears the message on that keystroke, while
  // typing in a fresh form stays quiet.
  function onEmailChange(value: string) {
    if (serverField === "email") setDismissedServerState(state);
    if (emailError)
      setErrors((current) => ({ ...current, email: validateEmailValue(value) }));
  }

  function onPasswordChange(value: string) {
    setPasswordValue(value);
    if (serverField === "password" || serverField === "confirmPassword")
      setDismissedServerState(state);
    if (passwordError || confirmError) {
      const checked = registration
        ? validateRegistrationPasswords(value, confirmValue)
        : { password: validatePasswordCharacters(value), confirmPassword: "" };
      setErrors((current) => ({
        ...current,
        password: passwordError ? checked.password : current.password,
        confirmPassword: confirmError
          ? checked.confirmPassword
          : current.confirmPassword,
      }));
    }
  }

  function onConfirmChange(value: string) {
    setConfirmValue(value);
    if (serverField === "confirmPassword") setDismissedServerState(state);
    if (confirmError)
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
        : {
            password: validatePasswordCharacters(password),
            confirmPassword: "",
          }),
    };
    setErrors(nextErrors);
    if (nextErrors.email || nextErrors.password || nextErrors.confirmPassword) {
      event.preventDefault();
      const selector = nextErrors.email
        ? "#bookmark-auth-email"
        : nextErrors.password
          ? "#bookmark-auth-password"
          : "#bookmark-auth-confirm";
      event.currentTarget
        .querySelector<HTMLInputElement>(selector)
        ?.focus();
    }
  }

  function parkPendingBookmark() {
    try {
      window.sessionStorage.setItem(
        PENDING_BOOKMARK_KEY,
        JSON.stringify({ postId, at: Date.now() }),
      );
    } catch {
      // OAuth return still lands back here; only auto-save is lost.
    }
  }

  const returnPath =
    typeof window !== "undefined"
      ? window.location.pathname + window.location.search
      : "/";
  const oauthHref = (provider: "google" | "github") =>
    `/auth/${provider}?next=${encodeURIComponent(returnPath)}`;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      dismissible={!pending}
      title="یه لحظه، اول وارد شو"
      description="برای ذخیره‌ی این مقاله وارد حسابت شو؛ همین‌جا می‌مانی و بوکمارک خودش ثبت می‌شود."
      className="nb-auth-modal"
    >
      <div
        role="tablist"
        aria-label="ورود یا ثبت‌نام"
        className="mb-3 grid grid-cols-2 gap-1 rounded-control bg-secondary p-1"
      >
        {(
          [
            ["login", "ورود"],
            ["register", "ثبت‌نام"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
              setMode(value);
              setErrors({ email: "", password: "", confirmPassword: "" });
              // The confirm field unmounts in login mode, so its
              // tracked value must not outlive the field itself.
              setConfirmValue("");
              setDismissedServerState(null);
            }}
            className={cn(
              "min-h-10 cursor-pointer rounded-control text-sm font-black transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              mode === value
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <form
        noValidate
        action={registration ? registerFormAction : loginFormAction}
        onSubmit={onSubmit}
        className="space-y-2.5"
      >
        <input type="hidden" name="csrfToken" value={token} />
        {registration && (
          <Field label="نام" htmlFor="bookmark-auth-name">
            <Input
              id="bookmark-auth-name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder="مثلاً کیان"
              className="min-h-11"
            />
          </Field>
        )}
        <Field label="ایمیل" htmlFor="bookmark-auth-email">
          <Input
            id="bookmark-auth-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder="you@example.com"
            className="min-h-11"
            data-autofocus=""
            onChange={(event) => onEmailChange(event.target.value)}
            aria-invalid={!!emailError}
            aria-describedby={emailError ? "bookmark-auth-email-error" : undefined}
          />
          {emailError && (
            <p id="bookmark-auth-email-error" className="text-sm text-destructive">
              {emailError}
            </p>
          )}
        </Field>
        <Field label="رمز عبور" htmlFor="bookmark-auth-password">
          <PasswordInput
            id="bookmark-auth-password"
            name="password"
            autoComplete={registration ? "new-password" : "current-password"}
            placeholder="••••••••"
            className="min-h-11"
            onChange={(event) => onPasswordChange(event.target.value)}
            aria-invalid={!!passwordError}
            aria-describedby={
              passwordError ? "bookmark-auth-password-error" : undefined
            }
          />
          {passwordError && (
            <p id="bookmark-auth-password-error" className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
        </Field>
        {registration && (
          <Field label="تکرار رمز عبور" htmlFor="bookmark-auth-confirm">
            <PasswordInput
              id="bookmark-auth-confirm"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="••••••••"
              className="min-h-11"
              onChange={(event) => onConfirmChange(event.target.value)}
              aria-invalid={!!confirmError}
              aria-describedby={
                confirmError ? "bookmark-auth-confirm-error" : undefined
              }
            />
            {confirmError && (
              <p id="bookmark-auth-confirm-error" className="text-sm text-destructive">
                {confirmError}
              </p>
            )}
          </Field>
        )}
        {registration && (
          <p className="text-xs text-muted-foreground">
            رمز دست‌کم ۸ نویسه با حرف و رقم انگلیسی و نماد باشد.
          </p>
        )}
        {state.status === "error" && !state.field && (
          <p role="alert" className="text-sm font-bold text-destructive">
            {state.message}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending || !token}
          loading={pending}
        >
          {pending
            ? registration
              ? "در حال ثبت‌نام…"
              : "در حال ورود…"
            : registration
              ? "ساخت حساب و ذخیره‌ی مقاله"
              : "ورود و ذخیره‌ی مقاله"}
        </Button>
      </form>

      <div
        className="my-3 flex items-center gap-3 text-xs text-muted-foreground"
        aria-hidden="true"
      >
        <span className="h-px flex-1 bg-border" />
        یا با
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          href={oauthHref("google")}
          onClick={parkPendingBookmark}
          className="inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-card px-3 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {oauthMessages.providers.google}
        </Link>
        <Link
          href={oauthHref("github")}
          onClick={parkPendingBookmark}
          className="inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-card px-3 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {oauthMessages.providers.github}
        </Link>
      </div>
    </Dialog>
  );
}
