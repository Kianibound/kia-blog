import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ResetPasswordForm } from "@/components/public/recovery-forms";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { resetPasswordAction } from "../auth-actions";

export const metadata = {
  title: "رمز تازه",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = single(params.token) ?? "";

  // The token is only consumed when the form is submitted, so mail
  // scanners that prefetch the link cannot burn it.
  if (!/^[0-9a-f]{64}$/.test(token)) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <div className="space-y-6 p-7">
          <h1 className="text-center text-2xl font-black">رمز تازه</h1>
          <p role="alert" className="text-center text-sm text-destructive">
            این لینک بازیابی معتبر نیست یا منقضی شده.
          </p>
          <p className="text-center text-sm text-muted-foreground">
            <Link
              href="/forgot-password"
              className="inline-flex min-h-10.5 items-center rounded-control px-2 text-sm font-bold text-brand focus-visible:outline-2 focus-visible:outline-ring"
            >
              دوباره درخواست بده
            </Link>
          </p>
        </div>
      </Card>
    );
  }

  return (
    <ResetPasswordForm
      action={resetPasswordAction}
      csrfToken={getAuthFormToken() ?? ""}
      token={token}
    />
  );
}
