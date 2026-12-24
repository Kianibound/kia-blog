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

test("registered notice shows once, strips its params, no duplicate toast", () => {
  assert.doesNotMatch(authForm, /AuthToasts/);
  assert.doesNotMatch(authForm, /toast\(/);
  assert.match(authForm, /history\.replaceState/);
  for (const param of ["registered", "loggedOut", "logout", "error", "reason"])
    assert.ok(authForm.includes(`"${param}"`), param);
  // Signed-in readers are redirected away from the login form.
  assert.match(loginPage, /getPublicAccount\(\)/);
  assert.match(loginPage, /redirect\(/);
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
