import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAdminActionUser, createAdminClient, rpc, listUsers } = vi.hoisted(() => ({
  requireAdminActionUser: vi.fn(),
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@/lib/admin-action-auth", () => ({ requireAdminActionUser }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import {
  fetchDashboardKpis,
  fetchRecentUsers,
  fetchRegistrationsByDay,
  fetchUserMetrics,
} from "@/lib/actions/dashboard";
import { getDashboardUserStatsOrNull } from "@/lib/data/dashboard-user-stats";

describe("dashboard user numbers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAdminActionUser.mockResolvedValue({ id: "admin" });
    createAdminClient.mockReturnValue({ rpc, auth: { admin: { listUsers } } });
  });

  it("denies access before creating a privileged client", async () => {
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(fetchUserMetrics()).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("builds user metrics from the stats RPC without listing Auth users", async () => {
    rpc.mockResolvedValue({
      data: {
        totalUsers: 10,
        usersWithProfiles: 7,
        setupCompletedCount: 4,
        newUsersThisWeek: 2,
        newUsersThisMonth: 5,
      },
      error: null,
    });
    await expect(fetchUserMetrics()).resolves.toEqual({
      totalUsers: 10,
      usersWithProfiles: 7,
      usersWithoutProfiles: 3,
      setupCompletedCount: 4,
      newUsersThisWeek: 2,
      newUsersThisMonth: 5,
    });
    expect(rpc).toHaveBeenCalledWith("admin_dashboard_user_stats");
    expect(listUsers).not.toHaveBeenCalled();
  });

  it("fills empty registration days with zero", async () => {
    // The helper keys days from local midnight, so pin both the zone and the clock.
    vi.stubEnv("TZ", "UTC");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-10T12:00:00Z") });
    rpc.mockResolvedValue({ data: { signupsByDay: { "2026-03-09": 3, "2026-03-10": 9 } }, error: null });
    const days = await fetchRegistrationsByDay(3);
    vi.useRealTimers();
    vi.unstubAllEnvs();
    expect(days).toHaveLength(3);
    expect(days.at(-1)).toEqual({ date: "2026-03-09", count: 3 });
    expect(days[0].count).toBe(0);
  });

  it("keeps the independent KPI counts when the stats RPC fails", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("function does not exist") });
    const query = { count: 4, not: () => query, gte: () => query, eq: () => query };
    createAdminClient.mockReturnValue({ rpc, from: () => ({ select: () => query }) });
    await expect(fetchDashboardKpis()).resolves.toEqual({
      usersCount: 0,
      lessonsCount: 4,
      completionsThisWeek: 4,
      pendingFeedback: 4,
    });
  });

  it("reads recent users from their own RPC", async () => {
    rpc.mockResolvedValue({ data: [{ id: "u1" }], error: null });
    await expect(fetchRecentUsers(5)).resolves.toEqual([{ id: "u1" }]);
    expect(rpc).toHaveBeenCalledWith("admin_dashboard_recent_users", { p_limit: 5 });
    expect(listUsers).not.toHaveBeenCalled();
  });

  it("returns null when the stats RPC fails, but still denies non-admins", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("function does not exist") });
    await expect(getDashboardUserStatsOrNull()).resolves.toBeNull();
    requireAdminActionUser.mockRejectedValue(new Error("Unauthorized"));
    await expect(getDashboardUserStatsOrNull()).rejects.toThrow("Unauthorized");
  });
});
