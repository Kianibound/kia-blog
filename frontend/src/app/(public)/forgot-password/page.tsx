import { ForgotPasswordForm } from "@/components/public/recovery-forms";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { forgotPasswordAction } from "../auth-actions";

export const metadata = {
  title: "بازیابی رمز عبور",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <ForgotPasswordForm
      action={forgotPasswordAction}
      csrfToken={getAuthFormToken() ?? ""}
    />
  );
}
