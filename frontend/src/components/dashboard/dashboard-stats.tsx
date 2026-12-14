import { avatarUrl } from "@/lib/cloudinary";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { cn, fa } from "@/lib/utils";
import { displayName } from "@/lib/display-name";

export type DashboardStat = { label: string; value: number };

export function DashboardStats({ stats }: { stats: DashboardStat[] }) {
  return (
    <section
      aria-label={copy.statsLabel}
      className={cn(
        "db-stats grid grid-cols-2 gap-4 pt-2",
        stats.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3",
      )}
    >
      {stats.map((stat) => (
        <div key={stat.label} className="db-stat space-y-2">
          <p className="text-4xl leading-tight font-extrabold">{fa(stat.value)}</p>
          <p className="text-sm font-medium opacity-80">{stat.label}</p>
        </div>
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
  const shownName = displayName(user.name, user.email, user.username);
  const initial = Array.from(shownName)[0] ?? "";
  return (
    <div className="db-stat db-stat-2 db-profile flex flex-wrap items-center gap-4">
      {user.avatarUrl ? (
        // User-uploaded avatar URL; next/image cannot optimize remote user content.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl(user.avatarUrl)}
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
          {fa(initial)}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-lg leading-tight font-extrabold wrap-anywhere">
          {fa(shownName)}
        </h2>
        <p dir="ltr" className="text-start wrap-anywhere">
          <bdi>{user.email}</bdi>
        </p>
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="category">{copy.roles.USER}</Badge>
        </p>
      </div>
      <Link
        href="/dashboard/avatar"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-card-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <PenLine aria-hidden="true" className="size-4.5" strokeWidth={2} />
        {copy.profileCard.editProfile}
      </Link>
    </div>
  );
}
