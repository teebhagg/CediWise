"use server";

import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type ScamGameAnalytics = {
  totals: { runs: number; players: number; avg_score: number; pass_rate: number };
  levels: { level: number; runs: number; players: number; avg_score: number; pass_rate: number; avg_seconds: number }[];
  daily: { day: string; runs: number }[];
  hardest: { id: string; label: string | null; answered: number; miss_rate: number }[];
};

export async function fetchScamGameAnalytics(days = 30): Promise<ScamGameAnalytics> {
  await requireAdminActionUser();
  const since = new Date(Date.now() - Math.min(Math.max(days, 1), 365) * 86_400_000).toISOString();
  const { data, error } = await createAdminClient().rpc("get_scam_game_analytics", { p_since: since });
  if (error) throw new Error(error.message);
  return data as ScamGameAnalytics;
}
