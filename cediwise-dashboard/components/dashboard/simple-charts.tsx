"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface DailyChartProps {
  data: { date: string; count: number }[];
  /** What is counted, for the tooltip and the data table. */
  label: string;
  color?: string;
  height?: number;
}

const formatDay = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** One count per day. */
export function DailyChart({ data, label, color = "var(--chart-1)", height = 240 }: DailyChartProps) {
  return (
    <>
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={height}>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              tickFormatter={formatDay}
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
              tickMargin={8}
            />
            <YAxis
              tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              width={32}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
              contentStyle={{
                backgroundColor: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                fontSize: 13,
              }}
              itemStyle={{ color: "var(--popover-foreground)" }}
              labelFormatter={(date) => formatDay(String(date))}
              formatter={(value: number | undefined) => [value ?? 0, label]}
            />
            <Area
              type="linear"
              dataKey="count"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              fill={color}
              fillOpacity={0.1}
              activeDot={{ r: 4, fill: color, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{label} per day</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">{label}</th></tr></thead>
        <tbody>
          {data.filter((row) => row.count > 0).map((row) => (
            <tr key={row.date}><th scope="row">{formatDay(row.date)}</th><td>{row.count}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
