import { AuthForm } from "@/components/public/auth-form";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { registerAction } from "../auth-actions";
import { getPublicAccount } from "@/lib/auth/current-user";
import { safeRedirectPath } from "@/lib/session/csrf";
import { redirect } from "next/navigation";

export const metadata = { title: "ثبت‌نام" };
export const dynamic = "force-dynamic";

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (await getPublicAccount()) {
    const target = safeRedirectPath(single(params.next), "/");
    redirect(
      target === "/login" || target === "/register" ||
        target.startsWith("/login?") || target.startsWith("/register?")
        ? "/"
        : target,
    );
  }
  const token = getAuthFormToken();
  return (
    <AuthForm
      mode="register"
      action={registerAction}
      csrfToken={token ?? ""}
      next={single(params.next) ?? "/"}
      available={token !== null}
    />
  );
}
