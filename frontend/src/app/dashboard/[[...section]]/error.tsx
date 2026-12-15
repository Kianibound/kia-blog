"use client";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DashboardUnavailable } from "@/components/dashboard/dashboard-states";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";

export default function DashboardRouteError({ reset }: { reset: () => void }) {
  return (
    <DashboardShell title={copy.title} description={copy.unavailable} currentPath="/dashboard">
      <DashboardUnavailable retryHref="/dashboard" onAutoRetry={reset} />
    </DashboardShell>
  );
}
