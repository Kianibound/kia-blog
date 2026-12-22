import {
  ResendVerificationForm,
  VerifyEmailForm,
} from "@/components/public/recovery-forms";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { resendVerificationAction, verifyEmailAction } from "../auth-actions";

export const metadata = {
  title: "تأیید ایمیل",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = single(params.token) ?? "";
  const csrfToken = getAuthFormToken() ?? "";

  // With a token: confirm explicitly (prefetch-safe). Without one:
  // ask for a fresh link. Result renders under the same form.
  if (/^[0-9a-f]{64}$/.test(token)) {
    return (
      <VerifyEmailForm
        action={verifyEmailAction}
        csrfToken={csrfToken}
        token={token}
      />
    );
  }

  return (
    <ResendVerificationForm
      action={resendVerificationAction}
      csrfToken={csrfToken}
    />
  );
}
