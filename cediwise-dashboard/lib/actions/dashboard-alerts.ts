"use server";

import { fetchDashboardKpis } from "@/lib/actions/dashboard";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { fetchSubscriptionMetrics } from "@/lib/actions/subscriptions";

export type DashboardAlert = {
  level: "warning" | "info";
  message: string;
  href?: string;
};

const PENDING_FEEDBACK_WARN = 5;

export async function fetchDashboardAlerts(): Promise<DashboardAlert[]> {
  await requireAdminActionUser();
  const alerts: DashboardAlert[] = [];
  try {
    const [kpis, subs] = await Promise.all([
      fetchDashboardKpis(),
      fetchSubscriptionMetrics(),
    ]);

    if (kpis.pendingFeedback >= PENDING_FEEDBACK_WARN) {
      alerts.push({
        level: "warning",
        message: `${kpis.pendingFeedback} lesson feedback item(s) need attention.`,
        href: "/learning-data/feedback",
      });
    }

    if (subs.trialsExpiringSoonCount > 0) {
      alerts.push({
        level: "info",
        message: `${subs.trialsExpiringSoonCount} trial(s) end within five days.`,
        href: "/subscriptions",
      });
    }
  } catch {
    // Non-fatal: omit alerts if metrics fail
  }
  return alerts;
}
