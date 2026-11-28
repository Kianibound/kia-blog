"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { fa } from "@/lib/utils";

export type DashboardStat = { label: string; value: number };

export function DashboardStats({ stats }: { stats: DashboardStat[] }) {
  return (
    <section aria-label={copy.statsLabel} className="grid gap-4 sm:grid-cols-3">
      {stats.map((stat) => (
        <Card key={stat.label} className="space-y-2 p-6">
          <p className="text-4xl leading-tight font-extrabold">{fa(stat.value)}</p>
          <p className="text-sm text-muted-foreground">{stat.label}</p>
        </Card>
      ))}
    </section>
  );
}

export type ProfileCardUser = {
  name: string | null;
  username: string;
  email: string;
  avatarUrl: string | null;
};

export function UserProfileCard({ user }: { user: ProfileCardUser }) {
  const displayName = user.name?.trim() || user.username;
  const initial = displayName.charAt(0);
  return (
    <Card className="flex flex-wrap items-center gap-4 p-6">
      {user.avatarUrl ? (
        // User-uploaded avatar URL; next/image cannot optimize remote user content.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.avatarUrl}
          alt=""
          width={64}
          height={64}
          className="size-16 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-brand text-2xl font-extrabold text-brand-foreground"
        >
          {initial}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-lg leading-tight font-extrabold wrap-anywhere">
          {fa(displayName)}
        </h2>
        <p dir="ltr" className="text-start wrap-anywhere">
          <bdi>{user.email}</bdi>
        </p>
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="category">{copy.roles.USER}</Badge>
        </p>
      </div>
      <Button
        size="md"
        variant="outline"
        onClick={() => toast(copy.profileCard.editToast)}
      >
        {copy.profileCard.editProfile}
      </Button>
    </Card>
  );
}
