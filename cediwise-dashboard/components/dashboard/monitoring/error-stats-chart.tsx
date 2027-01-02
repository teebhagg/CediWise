"use client";

import type { ErrorStatsData } from "@/lib/types/dashboard";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Sentry reports one total per day here, without a split by severity. */
export function ErrorStatsChart({ data }: { data: ErrorStatsData }) {
  if (data.error.length === 0) {
    return (
      <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
        No errors in this period
      </div>
    );
  }

  const chartData = data.error.map(({ date, value }) => ({
    label: new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Accra" }),
    value,
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
        <Tooltip
          contentStyle={{
            backgroundColor: "var(--popover)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
          }}
        />
        <Area
          type="linear"
          dataKey="value"
          name="Errors"
          stroke="var(--chart-4)"
          fill="var(--chart-4)"
          fillOpacity={0.12}
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
