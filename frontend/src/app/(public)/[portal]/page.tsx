import { notFound } from "next/navigation";
import { timingSafeEqual } from "node:crypto";
import { AuthForm } from "@/components/public/auth-form";
import { getAuthFormToken } from "@/lib/auth/form-token";
import { adminLoginAction } from "../auth-actions";

function portalMatches(portal: string): boolean {
  const expected = process.env.ADMIN_LOGIN_PATH?.trim().replace(/^\//, "");
  return (
    !!expected &&
    portal.length === expected.length &&
    timingSafeEqual(Buffer.from(portal), Buffer.from(expected))
  );
}

// Metadata must not reveal that an admin page exists on wrong paths.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ portal: string }>;
}) {
  const { portal } = await params;
  return portalMatches(portal)
    ? { title: "ورود ادمین", robots: { index: false, follow: false } }
    : { title: "پیدا نشد", robots: { index: false, follow: false } };
}
export const dynamic = "force-dynamic";

/**
 * Dedicated admin login at an unguessable path. The path itself is
 * a server env secret (ADMIN_LOGIN_PATH, e.g. "/kia-admin-<random>")
 * and never appears in public code, links, or the sitemap. Every
 * other single-segment path 404s exactly like an unknown page.
 * Static routes (about, login, …) still win over this segment.
 */
export default async function AdminPortalPage({
  params,
}: {
  params: Promise<{ portal: string }>;
}) {
  const { portal } = await params;
  if (!portalMatches(portal)) notFound();

  const token = getAuthFormToken();
  return (
    <AuthForm
      mode="login"
      admin
      action={adminLoginAction}
      csrfToken={token ?? ""}
      next="/dashboard"
      available={token !== null}
    />
  );
}
