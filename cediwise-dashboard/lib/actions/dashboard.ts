"use server";

import { getDashboardUserStats } from "@/lib/data/dashboard-user-stats";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CompletionsByDay,
  CompletionsByModule,
  DashboardKpis,
  ProfileBreakdown,
  RecentUser,
  RegistrationsByDay,
  UserMetrics,
} from "@/lib/types/dashboard";

export async function fetchDashboardKpis(): Promise<DashboardKpis> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);

    const [stats, lessonsRes, progressRes, feedbackRes] = await Promise.all([
      // A failed stats read must not take the other counts down with it.
      getDashboardUserStats().catch(() => null),
      admin.from("lessons").select("id", { count: "exact", head: true }),
      admin
        .from("user_lesson_progress")
        .select("id", { count: "exact", head: true })
        .not("completed_at", "is", null)
        .gte("completed_at", weekAgo.toISOString()),
      admin
        .from("lesson_feedback")
        .select("id", { count: "exact", head: true })
        .eq("is_resolved", false),
    ]);

    const completionsThisWeek = progressRes.count ?? 0;

    return {
      usersCount: stats?.totalUsers ?? 0,
      lessonsCount: lessonsRes.count ?? 0,
      completionsThisWeek,
      pendingFeedback: feedbackRes.count ?? 0,
    };
  } catch {
    return {
      usersCount: 0,
      lessonsCount: 0,
      completionsThisWeek: 0,
      pendingFeedback: 0,
    };
  }
}

/** Lesson completions in the last 7 days vs the prior 7 days (for WoW trends). */
export async function fetchCompletionsWeekOverWeek(): Promise<{
  current: number;
  previous: number;
}> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();
    const now = new Date();
    const thisStart = new Date(now);
    thisStart.setDate(thisStart.getDate() - 7);
    const prevStart = new Date(now);
    prevStart.setDate(prevStart.getDate() - 14);

    const [curRes, prevRes] = await Promise.all([
      admin
        .from("user_lesson_progress")
        .select("id", { count: "exact", head: true })
        .not("completed_at", "is", null)
        .gte("completed_at", thisStart.toISOString()),
      admin
        .from("user_lesson_progress")
        .select("id", { count: "exact", head: true })
        .not("completed_at", "is", null)
        .gte("completed_at", prevStart.toISOString())
        .lt("completed_at", thisStart.toISOString()),
    ]);

    return {
      current: curRes.count ?? 0,
      previous: prevRes.count ?? 0,
    };
  } catch {
    return { current: 0, previous: 0 };
  }
}

export async function fetchCompletionsByDay(
  days = 14
): Promise<CompletionsByDay> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();
    const start = new Date();
    start.setDate(start.getDate() - days);
    start.setHours(0, 0, 0, 0);

    const { data } = await admin
      .from("user_lesson_progress")
      .select("completed_at")
      .not("completed_at", "is", null)
      .gte("completed_at", start.toISOString());

    const byDate = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      byDate.set(d.toISOString().slice(0, 10), 0);
    }
    for (const row of data ?? []) {
      const date = (row.completed_at as string)?.slice(0, 10);
      if (date && byDate.has(date)) {
        byDate.set(date, (byDate.get(date) ?? 0) + 1);
      }
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  } catch {
    return [];
  }
}

export async function fetchCompletionsByModule(): Promise<CompletionsByModule> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();
    const { data: progress } = await admin
      .from("user_lesson_progress")
      .select("lesson_id")
      .not("completed_at", "is", null);

    const lessonIds = [...new Set((progress ?? []).map((p) => p.lesson_id))];
    if (lessonIds.length === 0) {
      return [];
    }

    const { data: lessons } = await admin
      .from("lessons")
      .select("id, module")
      .in("id", lessonIds);

    const moduleCounts = new Map<string, number>();
    const lessonToModule = new Map(
      (lessons ?? []).map((l) => [l.id, l.module])
    );
    for (const p of progress ?? []) {
      const mod = lessonToModule.get(p.lesson_id) ?? "Unknown";
      moduleCounts.set(mod, (moduleCounts.get(mod) ?? 0) + 1);
    }
    return Array.from(moduleCounts.entries())
      .sort(([, a], [, b]) => b - a)
      .map(([module, count]) => ({ module, count }));
  } catch {
    return [];
  }
}

export async function fetchUserMetrics(): Promise<UserMetrics> {
  await requireAdminActionUser();
  try {
    const stats = await getDashboardUserStats();
    return {
      totalUsers: stats.totalUsers,
      usersWithProfiles: stats.usersWithProfiles,
      usersWithoutProfiles: stats.totalUsers - stats.usersWithProfiles,
      newUsersThisWeek: stats.newUsersThisWeek,
      newUsersThisMonth: stats.newUsersThisMonth,
      setupCompletedCount: stats.setupCompletedCount,
    };
  } catch {
    return {
      totalUsers: 0,
      usersWithProfiles: 0,
      usersWithoutProfiles: 0,
      newUsersThisWeek: 0,
      newUsersThisMonth: 0,
      setupCompletedCount: 0,
    };
  }
}

export async function fetchRegistrationsByDay(
  days = 30
): Promise<RegistrationsByDay> {
  await requireAdminActionUser();
  try {
    const { signupsByDay } = await getDashboardUserStats();
    const start = new Date();
    start.setDate(start.getDate() - days);
    start.setHours(0, 0, 0, 0);

    return Array.from({ length: days }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const date = d.toISOString().slice(0, 10);
      return { date, count: signupsByDay[date] ?? 0 };
    });
  } catch {
    return [];
  }
}

export async function fetchProfileBreakdown(): Promise<ProfileBreakdown> {
  await requireAdminActionUser();
  try {
    const metrics = await fetchUserMetrics();
    if (metrics.totalUsers === 0) return [];
    const colors = [
      "var(--chart-1)",
      "var(--chart-2)",
      "var(--chart-3)",
      "var(--chart-4)",
      "var(--chart-5)",
    ];
    const profileIncomplete =
      metrics.usersWithProfiles - metrics.setupCompletedCount;
    return [
      {
        name: "Setup completed",
        value: metrics.setupCompletedCount,
        fill: colors[0],
      },
      {
        name: "Profile incomplete",
        value: profileIncomplete,
        fill: colors[1],
      },
      {
        name: "No profile",
        value: metrics.usersWithoutProfiles,
        fill: colors[2],
      },
    ].filter((d) => d.value > 0);
  } catch {
    return [];
  }
}

export async function fetchRecentUsers(limit = 10): Promise<RecentUser[]> {
  await requireAdminActionUser();
  try {
    // Personal data: never put this behind a cross-request cache.
    const { data, error } = await createAdminClient().rpc(
      "admin_dashboard_recent_users",
      { p_limit: limit }
    );
    if (error) throw error;
    return (data ?? []) as RecentUser[];
  } catch {
    return [];
  }
}
