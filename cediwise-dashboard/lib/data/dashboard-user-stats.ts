import { cache } from "react";
import { unstable_cache } from "next/cache";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type DashboardUserStats = {
  totalUsers: number;
  usersWithProfiles: number;
  setupCompletedCount: number;
  newUsersThisWeek: number;
  newUsersPreviousWeek: number;
  newUsersThisMonth: number;
  newUsersPreviousMonth: number;
  signupsByDay: Record<string, number>;
};

// Aggregates only (no personal data), shared across requests for one minute.
const readStats = unstable_cache(
  async (): Promise<DashboardUserStats> => {
    const { data, error } = await createAdminClient().rpc("admin_dashboard_user_stats");
    if (error) throw error;
    return data as DashboardUserStats;
  },
  ["admin-dashboard-user-stats"],
  { revalidate: 60 }
);

/** Authorizes on every render, outside the cross-request cache. */
export const getDashboardUserStats = cache(async () => {
  await requireAdminActionUser();
  return readStats();
});

/** For the home page: a failed read hides trends instead of failing the page. */
export const getDashboardUserStatsOrNull = async () => {
  await requireAdminActionUser();
  return getDashboardUserStats().catch(() => null);
};
