import { getCachedDashboardKpis, getCachedSubscriptionMetrics } from "@/lib/data/dashboard-metrics";
import { cn } from "@/lib/utils";
import Link from "next/link";

export async function DashboardAlertsBanner() {
  const [kpis, subscriptions] = await Promise.all([
    getCachedDashboardKpis(),
    getCachedSubscriptionMetrics(),
  ]);
  const derivedAlerts = [
    ...(kpis.pendingFeedback >= 5
      ? [{ level: "warning" as const, message: `${kpis.pendingFeedback} lesson feedback item(s) need attention.`, href: "/learning-data/feedback" }]
      : []),
    ...(subscriptions.trialsExpiringSoonCount > 0
      ? [{ level: "info" as const, message: `${subscriptions.trialsExpiringSoonCount} trial(s) end within five days.`, href: "/subscriptions" }]
      : []),
  ];
  if (derivedAlerts.length === 0) return null;

  return (
    <div className="space-y-2" role="region" aria-label="Dashboard alerts">
        {derivedAlerts.map((a, i) => (
        <div
          key={`${a.message}-${i}`}
          className={cn(
            "rounded-lg border px-3 py-2.5 text-sm",
            a.level === "warning"
              ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100"
              : "border-border bg-muted/50 text-foreground"
          )}
        >
          {a.href ? (
            <Link href={a.href} className="font-medium underline-offset-4 hover:underline">
              {a.message}
            </Link>
          ) : (
            <span className="font-medium">{a.message}</span>
          )}
        </div>
      ))}
    </div>
  );
}
