import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseProfile } from "../src/lib/profile-contract.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const authForm = read("../src/components/public/auth-form.tsx");
const oauthButtons = read("../src/components/public/oauth-buttons.tsx");
const viewerContext = read("../src/components/public/viewer-context.ts");
const accountEntry = read("../src/components/public/account-entry.tsx");
const loginPage = read("../src/app/(public)/login/page.tsx");
const registeredNotice = read(
  "../src/components/public/registered-notice.tsx",
);
const changePasswordForm = read(
  "../src/components/dashboard/change-password-form.tsx",
);

test("OAuth buttons come before the email form with brand surfaces", () => {
  assert.ok(
    authForm.indexOf("<OAuthButtons") < authForm.indexOf("<form"),
    "OAuth must render before the email form",
  );
  assert.match(authForm, /max-w-xl/);
  assert.match(oauthButtons, /#4285F4/); // Google blue in the G mark
  assert.match(oauthButtons, /bg-\[#24292f\]/); // GitHub near-black
  assert.match(oauthButtons, /grid-cols-2/);
  // Admin portal never renders OAuth.
  assert.match(authForm, /\{!admin && \(\s*<>\s*<OAuthButtons/);
});

test("registered panel is persistent, closable, resendable, no toast", () => {
  assert.doesNotMatch(authForm, /AuthToasts/);
  assert.doesNotMatch(registeredNotice, /toast\(|alert\(/);
  // Latched visibility + sessionStorage mirror: refresh keeps it,
  // router re-render without ?registered=1 cannot vanish it.
  assert.match(registeredNotice, /useSyncExternalStore/);
  assert.match(registeredNotice, /justRegistered \|\| storedFlag/);
  assert.match(registeredNotice, /PENDING_VERIFICATION_KEY/);
  assert.match(registeredNotice, /sessionStorage\.setItem/);
  assert.match(registeredNotice, /sessionStorage\.removeItem/);
  // Param still stripped so the URL never re-triggers it.
  assert.match(registeredNotice, /history\.replaceState/);
  for (const param of ["registered", "loggedOut", "logout", "error", "reason"])
    assert.ok(registeredNotice.includes(`"${param}"`), param);
  // Exact guidance: inbox + spam, click link, come back, 24h.
  assert.match(registeredNotice, /inbox/);
  assert.match(registeredNotice, /spam/);
  assert.match(registeredNotice, /۲۴ ساعت/);
  assert.match(registeredNotice, /ارسال دوباره‌ی لینک تأیید/);
  assert.match(registeredNotice, /aria-label="بستن پیام تأیید ایمیل"/);
  // Login page wires the panel + resend action; signed-in readers
  // are redirected away and never see it.
  assert.match(loginPage, /registeredNotice=\{registeredNotice\}/);
  assert.match(loginPage, /resendVerificationAction=\{resendVerificationAction\}/);
  assert.match(loginPage, /getPublicAccount\(\)/);
  assert.match(loginPage, /redirect\(/);
  // Other landing notices are latched too (same vanish bug).
  assert.match(authForm, /const \[latchedNotice\] = useState\(notice\)/);
  // GitHub mark is explicitly white inside its own disc.
  assert.match(oauthButtons, /fill="#ffffff"/);
  assert.match(oauthButtons, /bg-white\/15/);
});

test("logout is latched guest with an instant notification", () => {
  assert.match(viewerContext, /loggedOutLatch = true/);
  assert.match(viewerContext, /if \(loggedOutLatch\) return;/);
  // Toast fires in the click handler, before the backend action.
  const toastAt = accountEntry.indexOf('toast("از حسابت خارج شدی.")');
  const actionAt = accountEntry.indexOf("logoutInPlaceAction(formData)");
  assert.ok(toastAt !== -1 && actionAt !== -1 && toastAt < actionAt);
  // Successful logout never reconcile-refetches (no avatar flicker);
  // only the failure branch restores via refresh.
  const okBranch = accountEntry.slice(accountEntry.indexOf("if (ok) {"));
  assert.doesNotMatch(
    okBranch.slice(0, okBranch.indexOf("} else {")),
    /refreshViewerContextInPlace/,
  );
});

test("change password form: three eye fields, under-form result, forgot link", () => {
  assert.equal(changePasswordForm.match(/<PasswordInput/g)?.length, 3);
  assert.match(changePasswordForm, /autoComplete="current-password"/);
  assert.equal(
    changePasswordForm.match(/autoComplete="new-password"/g)?.length,
    2,
  );
  assert.match(changePasswordForm, /href="\/forgot-password"/);
  assert.doesNotMatch(changePasswordForm, /alert\(|toast\(/);
  assert.match(changePasswordForm, /role="status"/);
  assert.match(changePasswordForm, /role="alert"/);
  // OAuth-only guidance instead of a doomed form.
  assert.match(changePasswordForm, /if \(!hasPassword\)/);
});

test("parseProfile carries hasPassword only when boolean", () => {
  const base = {
    id: "u1",
    email: "user@example.test",
    username: "user_hash",
    name: null,
    avatarUrl: null,
  };
  assert.equal(parseProfile({ ...base, hasPassword: false }).hasPassword, false);
  assert.equal(parseProfile({ ...base, hasPassword: true }).hasPassword, true);
  assert.equal(parseProfile(base).hasPassword, undefined);
  assert.equal(
    parseProfile({ ...base, hasPassword: "yes" }).hasPassword,
    undefined,
  );
});
