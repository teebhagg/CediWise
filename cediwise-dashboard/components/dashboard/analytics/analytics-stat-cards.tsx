"use client";

import type { StatCardData } from "@/lib/types/dashboard";
import { StatCard, type StatCardTrend } from "@/components/dashboard/stat-card";

interface AnalyticsStatCardsProps {
  activeUsers: { dau: StatCardData; wau: StatCardData; mau: StatCardData };
  newUsers: StatCardData;
}

function toTrend(data: StatCardData, polarity: StatCardTrend["polarity"]): StatCardTrend | undefined {
  if (data.delta === null || data.deltaLabel === "") return undefined;
  return { change: data.delta, periodLabel: data.deltaLabel, polarity };
}

export function AnalyticsStatCards({ activeUsers, newUsers }: AnalyticsStatCardsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Active today"
        value={activeUsers.dau.value}
        description="People who used the app in the last day"
        variant="primary"
        trend={toTrend(activeUsers.dau, "higher_is_better")}
      />
      <StatCard
        title="Active this week"
        value={activeUsers.wau.value}
        description="In the last 7 days"
        variant="primary"
        trend={toTrend(activeUsers.wau, "higher_is_better")}
      />
      <StatCard
        title="Active this month"
        value={activeUsers.mau.value}
        description="In the last 30 days (365 on the 1 year view)"
        variant="primary"
        trend={toTrend(activeUsers.mau, "higher_is_better")}
      />
      <StatCard
        title="Daily visits"
        value={newUsers.value}
        description="Each active person counted once a day"
        variant="primary"
        trend={toTrend(newUsers, "higher_is_better")}
      />
    </div>
  );
}
