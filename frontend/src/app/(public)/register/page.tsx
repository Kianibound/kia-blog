import { AuthForm } from "@/components/public/auth-form";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { registerAction } from "../auth-actions";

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
