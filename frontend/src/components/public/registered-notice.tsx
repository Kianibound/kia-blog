"use client";

import {
  useActionState,
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { MailCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import {
  initialRecoveryFormState,
  validateEmailValue,
  type RecoveryFormState,
} from "@/lib/auth/form-state";

/**
 * Persistent «verify your email» panel shown on the login page
 * after registration.
 *
 * Why this exists: the old notice was a one-line paragraph driven
 * by the ?registered=1 query param. Stripping that param with
 * history.replaceState makes the Next router re-render the page
 * from the server, the param is gone, and the notice vanished in
 * under a second — before the reader could learn they must verify
 * their email. So this panel latches its own visibility in state,
 * mirrors it in sessionStorage (survives refresh, dies with the
 * tab, cleared on manual close and on login submit), and never
 * disappears on its own. No toast, no alert: it sits with the
 * form until the reader closes it or signs in.
 */
export const PENDING_VERIFICATION_KEY = "kia-pending-verification";
export const PENDING_VERIFICATION_EMAIL_KEY =
  "kia-pending-verification-email";

const CHANGE_EVENT = "kia-pending-verification-change";

function subscribeToPending(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readPendingFlag(): boolean {
  try {
    return window.sessionStorage.getItem(PENDING_VERIFICATION_KEY) === "1";
  } catch {
    return false;
  }
}

function readPendingEmail(): string {
  try {
    return (
      window.sessionStorage.getItem(PENDING_VERIFICATION_EMAIL_KEY) ?? ""
    );
  } catch {
    return "";
  }
}

export function clearPendingVerification() {
  try {
    window.sessionStorage.removeItem(PENDING_VERIFICATION_KEY);
    window.sessionStorage.removeItem(PENDING_VERIFICATION_EMAIL_KEY);
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

type ResendAction = (
  state: RecoveryFormState,
  formData: FormData,
) => Promise<RecoveryFormState>;

export function RegisteredNotice({
  justRegistered,
  loggedOutLanding = false,
  csrfToken,
  resendAction,
}: {
  /** Landed here straight from a successful registration. */
  justRegistered: boolean;
  /** Landed here from a logout: the reminder ends for good. */
  loggedOutLanding?: boolean;
  csrfToken: string;
  resendAction: ResendAction;
}) {
  // Visibility is derived, never prop-driven state: the landing
  // prop covers the first paint, the sessionStorage flag (an
  // external store) covers refresh/return in the same tab, and
  // only the reader's own close button dismisses it. Stripping
  // ?registered=1 re-renders this page from the server, but
  // neither source follows the param back down — that was the
  // under-a-second disappearance bug.
  const storedFlag = useSyncExternalStore(
    subscribeToPending,
    readPendingFlag,
    () => false,
  );
  const storedEmail = useSyncExternalStore(
    subscribeToPending,
    readPendingEmail,
    () => "",
  );
  const [dismissed, setDismissed] = useState(false);
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const email = emailOverride ?? storedEmail;
  const [emailError, setEmailError] = useState("");
  const [state, formAction, pending] = useActionState(
    resendAction,
    initialRecoveryFormState,
  );

  useEffect(() => {
    if (loggedOutLanding) {
      clearPendingVerification();
    } else if (justRegistered) {
      try {
        window.sessionStorage.setItem(PENDING_VERIFICATION_KEY, "1");
        window.dispatchEvent(new Event(CHANGE_EVENT));
      } catch {
        // sessionStorage unavailable: the landing prop still shows
        // the panel now; it just won't survive a refresh.
      }
    }
    // Strip the landing params so a copied/refreshed URL does not
    // re-trigger anything; the panel itself is store-driven now.
    const url = new URL(window.location.href);
    const landingParams = ["registered", "loggedOut", "logout", "error", "reason"];
    if (landingParams.some((name) => url.searchParams.has(name))) {
      landingParams.forEach((name) => url.searchParams.delete(name));
      window.history.replaceState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }, [justRegistered, loggedOutLanding]);

  const visible =
    !dismissed && !loggedOutLanding && (justRegistered || storedFlag);
  if (!visible) return null;

  function close() {
    setDismissed(true);
    clearPendingVerification();
  }

  function onResendSubmit(event: FormEvent<HTMLFormElement>) {
    const value = String(
      new FormData(event.currentTarget).get("email") ?? "",
    );
    const error = validateEmailValue(value);
    setEmailError(error);
    if (error) {
      event.preventDefault();
      event.currentTarget
        .querySelector<HTMLInputElement>("#registered-resend-email")
        ?.focus();
    }
  }

  const shownEmailError =
    emailError ||
    (state.status === "error" && state.field === "email" ? state.message : "");

  return (
    <section
      role="status"
      aria-label="ثبت‌نام انجام شد؛ ایمیلت را تأیید کن"
      className="relative rounded-surface border border-brand bg-secondary px-4 py-4 text-sm sm:px-5"
    >
      <button
        type="button"
        onClick={close}
        aria-label="بستن پیام تأیید ایمیل"
        className="absolute end-2 top-2 inline-flex size-11 items-center justify-center rounded-control text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
      <p className="flex items-center gap-2 pe-10 text-base font-black">
        <MailCheck aria-hidden="true" className="size-6 shrink-0 text-brand" />
        ثبت‌نامت انجام شد؛ حالا ایمیلت را تأیید کن
      </p>
      <ol className="mt-3 list-none space-y-1.5 leading-7">
        <li>
          ۱. لینک تأیید ایمیل را برایت فرستادیم
          {email ? (
            <>
              {" "}
              به <span dir="ltr" className="font-bold">{email}</span>
            </>
          ) : null}
          .
        </li>
        <li>۲. inbox ایمیلت را چک کن؛ اگر نیامد، پوشه‌ی spam را هم ببین.</li>
        <li>۳. روی لینک تأیید داخل ایمیل بزن.</li>
        <li>۴. بعد برگرد همین‌جا و با ایمیل و رمزت وارد شو.</li>
      </ol>
      <p className="mt-2 text-muted-foreground">
        لینک تأیید ۲۴ ساعت اعتبار دارد. این پیام تا وقتی خودت نبندیش یا وارد
        نشوی همین‌جا می‌ماند.
      </p>

      <form
        noValidate
        action={formAction}
        onSubmit={onResendSubmit}
        className="mt-4 border-t border-dashed border-border pt-4"
      >
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <p className="font-bold">ایمیل نیامد؟ لینک تازه بفرستیم:</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <Field label="ایمیل" htmlFor="registered-resend-email">
              <Input
                id="registered-resend-email"
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                placeholder="you@example.com"
                className="min-h-11"
                value={email}
                onChange={(event) => {
                  setEmailOverride(event.target.value);
                  if (shownEmailError)
                    setEmailError(validateEmailValue(event.target.value));
                }}
                aria-invalid={!!shownEmailError}
                aria-describedby={
                  shownEmailError ? "registered-resend-email-error" : undefined
                }
              />
              <p
                id="registered-resend-email-error"
                className="text-sm text-destructive"
              >
                {shownEmailError}
              </p>
            </Field>
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="min-h-11 shrink-0 sm:mt-7"
            disabled={pending || !csrfToken}
            loading={pending}
          >
            {pending ? "در حال فرستادن…" : "ارسال دوباره‌ی لینک تأیید"}
          </Button>
        </div>
        <div aria-live="polite" aria-atomic="true">
          {state.status === "success" && (
            <p role="status" className="mt-2 rounded-surface bg-card px-3 py-2">
              {state.message}
            </p>
          )}
          {state.status === "error" && !state.field && (
            <p role="alert" className="mt-2 text-destructive">
              {state.message}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
