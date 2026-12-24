"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { validatePasswordCharacters, validateRegistrationPasswords } from "@/lib/registration-validation";
import { GitHubMark, githubButtonClass, GoogleMark, googleButtonClass } from "./oauth-buttons";

export type AuthChoice = { operation: "login" | "register"; provider: "email" | "google" | "github"; role: "USER" | "AUTHOR"; password?: string; confirmPassword?: string };
export type SimulateAuth = (choice: AuthChoice) => Promise<boolean>;

export function AuthScreen({ registration = false, simulate }: { registration?: boolean; simulate?: SimulateAuth }) {
  const router = useRouter();
  // Native form submission must stay unavailable before the client handler exists.
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const locked = useRef(false);
  const [role, setRole] = useState<"USER" | "AUTHOR">("USER");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState({ email: "", password: "", confirmPassword: "" });
  const [passwordValue, setPasswordValue] = useState("");
  const [confirmValue, setConfirmValue] = useState("");
  const title = registration ? "ثبت‌نام" : "ورود";

  async function submit(provider: AuthChoice["provider"], passwords?: { password: string; confirmPassword: string }) {
    if (!simulate || locked.current) return;
    locked.current = true;
    setPending(true);
    setError("");
    try {
      const ok = await simulate({ operation: registration ? "register" : "login", provider, role: registration ? "USER" : role, ...(registration && provider === "email" ? passwords : {}) });
      if (ok) { router.push("/"); router.refresh(); }
      else setError("شبیه‌سازی انجام نشد. دوباره تلاش کنید.");
    } catch { setError("ارتباط با پیش‌نمایش برقرار نشد. دوباره تلاش کنید."); }
    finally { locked.current = false; setPending(false); }
  }

  return <Card className="mx-auto w-full max-w-xl">
    <div className="space-y-4 p-5 sm:p-6">
      <h1 className="text-center text-2xl font-black">{title}</h1>
      <p className="text-center text-sm text-muted-foreground">{simulate ? "این فرم فقط شبیه‌سازی آزمایشی است؛ از اطلاعات واقعی استفاده نکنید. ورود با گوگل و گیت‌هاب به سرویس خارجی متصل نمی‌شود." : "ورود و ثبت‌نام هنوز فعال نیست. اتصال امن حساب‌ها در مرحلهٔ بعد فراهم می‌شود."}</p>
      {registration ? <p className="text-center text-sm text-muted-foreground">ثبت‌نام فقط برای حساب کاربر است.</p> : <p className="text-center text-sm text-muted-foreground">انتخاب نوع ورود، دسترسی یا نقش حساب را تغییر نمی‌دهد.</p>}
      <form noValidate onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const email = String(data.get("email") ?? "").trim();
        const password = String(data.get("password") ?? "");
        const confirmPassword = String(data.get("confirmPassword") ?? "");
        const next = { email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "یک ایمیل معتبر وارد کنید.", ...(registration ? validateRegistrationPasswords(password, confirmPassword) : { password: validatePasswordCharacters(password), confirmPassword: "" }) };
        setErrors(next);
        if (next.email || next.password || next.confirmPassword) { event.currentTarget.querySelector<HTMLInputElement>(next.email ? "#auth-email" : next.password ? "#auth-password" : "#auth-confirm-password")?.focus(); return; }
        void submit("email", { password, confirmPassword });
      }} className="space-y-4">
        <fieldset disabled={!hydrated || pending || !simulate} className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className={googleButtonClass} onClick={() => void submit("google")}><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#f1f3f4]"><GoogleMark /></span><span className="min-w-0 text-center">{title} با Google</span></button>
            <button type="button" className={githubButtonClass} onClick={() => void submit("github")}><span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15"><GitHubMark /></span><span className="min-w-0 text-center text-white">{title} با GitHub</span></button>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            یا با ایمیل
            <span className="h-px flex-1 bg-border" />
          </div>
          {!registration && <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-2 font-medium">نوع ورود</legend>
            {([ ["USER", "کاربر"], ["AUTHOR", "نویسنده"] ] as const).map(([value, label]) => <label key={value} className="flex min-h-12 items-center gap-2"><input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} />{label}</label>)}
          </fieldset>}
          <Field label="ایمیل" htmlFor="auth-email"><Input id="auth-email" name="email" type="email" dir="ltr" autoComplete="email" onChange={event => { if (errors.email) setErrors(current => ({ ...current, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(event.target.value.trim()) ? "" : "یک ایمیل معتبر وارد کنید." })); }} aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} /><p id="email-error" className="text-sm text-destructive">{errors.email}</p></Field>
          <Field label="گذرواژه" htmlFor="auth-password"><PasswordInput id="auth-password" name="password" autoComplete={registration ? "new-password" : "current-password"} onChange={event => { const value = event.target.value; setPasswordValue(value); if (errors.password || errors.confirmPassword) { const checked = registration ? validateRegistrationPasswords(value, confirmValue) : { password: validatePasswordCharacters(value), confirmPassword: "" }; setErrors(current => ({ ...current, password: errors.password ? checked.password : current.password, confirmPassword: errors.confirmPassword ? checked.confirmPassword : current.confirmPassword })); } }} aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-error" : registration ? "password-hint" : undefined} />{registration && <p id="password-hint" className="text-sm text-muted-foreground">دست‌کم ۸ نویسه، شامل حرف انگلیسی، رقم انگلیسی و نماد؛ بدون فاصله یا نویسهٔ فارسی و غیرانگلیسی.</p>}<p id="password-error" className="text-sm text-destructive">{errors.password}</p></Field>
          {registration && <Field label="تکرار گذرواژه" htmlFor="auth-confirm-password"><PasswordInput id="auth-confirm-password" name="confirmPassword" autoComplete="new-password" onChange={event => { const value = event.target.value; setConfirmValue(value); if (errors.confirmPassword) setErrors(current => ({ ...current, confirmPassword: validateRegistrationPasswords(passwordValue, value).confirmPassword })); }} aria-invalid={!!errors.confirmPassword} aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined} /><p id="confirm-password-error" className="text-sm text-destructive">{errors.confirmPassword}</p></Field>}
          <Button type="submit" size="lg" className="w-full">{title} با ایمیل</Button>
        </fieldset>
      </form>
      <div aria-live="polite" aria-atomic="true">{pending && <p role="status">در حال شبیه‌سازی…</p>}{error && <p role="alert" className="text-destructive">{error}</p>}</div>
      <Link href={registration ? "/login" : "/register"} className="flex min-h-10.5 w-full items-center justify-center rounded-control px-4 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring">{registration ? "ورود" : "ثبت‌نام"}</Link>
    </div>
  </Card>;
}
