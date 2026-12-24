import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductionAvatarEditor } from "@/components/dashboard/production-avatar-editor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { profileMessages as copy } from "@/i18n/messages/profile.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadProfile } from "@/lib/dashboard/profile";
import { fa } from "@/lib/utils";

export function ProductionAvatarLoading() {
  return (
    <Card className="db-row min-h-96 space-y-6 p-4 sm:p-5" aria-busy="true">
      <p role="status">{copy.title}…</p>
      <Skeleton className="size-21 rounded-full motion-reduce:animate-none" />
      <Skeleton className="h-11 w-full motion-reduce:animate-none" />
      <Skeleton className="h-11 w-48 motion-reduce:animate-none" />
    </Card>
  );
}

export async function ProductionAvatar({
  account,
  heading = true,
}: {
  account: PublicAccount;
  /** False on its own tab (shell heading already shows title/description). */
  heading?: boolean;
}) {
  // All roles: the profile/avatar endpoints are scoped to the signed-in user.
  const result = await loadProfile();
  if (result.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent("/dashboard/avatar")}`,
    );
  if (result.status === "unavailable")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.loadError}</p>
        <form action="/dashboard/avatar" method="get">
          <Button size="md" type="submit" className="motion-reduce:transition-none">
            {copy.retry}
          </Button>
        </form>
      </Card>
    );

  const roleLabel =
    account.user.role === "ADMIN"
      ? copy.roleAdmin
      : account.user.role === "AUTHOR"
        ? copy.roleAuthor
        : copy.roleUser;

  return (
    <div className="space-y-6">
      {heading && (
        <div className="space-y-2">
          <h2 className="text-lg leading-tight font-extrabold">{copy.title}</h2>
          <p className="text-muted-foreground">{copy.description}</p>
        </div>
      )}
      <ProductionAvatarEditor
        key={result.profile.avatarUrl ?? "none"}
        initialAvatarUrl={result.profile.avatarUrl}
        csrfToken={account.csrfToken}
        hasPassword={result.profile.hasPassword ?? true}
        profile={{
          name: fa(result.profile.name?.trim() || result.profile.username),
          rawName: result.profile.name?.trim() ?? "",
          username: result.profile.username,
          email: result.profile.email,
          roleLabel,
        }}
      />
      <Link
        href="/dashboard"
        className="inline-flex min-h-11 items-center rounded-control px-4 underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copy.back}
      </Link>
    </div>
  );
}
