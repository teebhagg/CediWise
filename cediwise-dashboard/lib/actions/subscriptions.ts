"use server";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import {
  calculateSubscriptionMrr,
  parsePlanPriceCatalog,
  type ContractedPrice,
} from "@/lib/pricing/planCatalog";
import type {
  SubscriptionMetrics,
  TierDistribution,
  SubscriptionActivityEntry,
  SubscriptionActivityByDay,
} from "@/lib/types/dashboard";

const ZERO_METRICS: SubscriptionMetrics = {
  totalSubscriptions: 0,
  freeCount: 0,
  budgetCount: 0,
  smeCount: 0,
  trialCount: 0,
  trialsExpiringSoonCount: 0,
  paidActiveCount: 0,
  mrr: 0,
  projectedArr: 0,
  mrrIncomplete: true,
};

// One subscriptions read per render, shared by the KPI cards and the tier chart.
// Not exported: callers must go through fetchSubscriptionMetrics for the admin check.
const loadSubscriptionMetrics = cache(async (): Promise<SubscriptionMetrics> => {
  try {
    const admin = createAdminClient();

    const { data: subs, error: subscriptionsError } = await admin
      .from("subscriptions")
      .select("user_id, plan, status, pending_tier, billing_cycle, trial_ends_at");
    if (subscriptionsError) throw new Error("Could not load subscription metrics");

    let planPrices: ReturnType<typeof parsePlanPriceCatalog> = null;
    const { data: catalogData, error: catalogError } = await admin.functions.invoke(
      "billing-plan-catalog",
      { method: "GET" },
    );
    if (!catalogError) {
      planPrices = parsePlanPriceCatalog(catalogData);
    }

    const rows = subs ?? [];
    const freeCount = rows.filter((r) => r.plan === "free").length;
    const budgetCount = rows.filter((r) => r.plan === "budget").length;
    const smeCount = rows.filter((r) => r.plan === "sme").length;
    const trialCount = rows.filter((r) => r.status === "trial").length;
    const paidActiveCount = rows.filter(
      (r) => r.status === "active" && r.plan !== "free"
    ).length;

    const now = Date.now();
    const trialsExpiringSoonCount = rows.filter((r) => {
      if (r.status !== "trial" || !r.trial_ends_at) return false;
      const end = Date.parse(r.trial_ends_at);
      return Number.isFinite(end) && end > now && end <= now + 5 * 86400000;
    }).length;

    const paidRows = rows.filter((r) => r.status === "active" && r.plan !== "free");
    const paidUserIds = paidRows.map((row) => row.user_id).filter((id): id is string => typeof id === "string");
    const contractAmounts = new Map<string, ContractedPrice>();
    let contractLookupFailed = false;
    if (paidUserIds.length > 0) {
      const { data: contracts, error: contractError } = await admin
        .from("subscription_contract_prices")
        .select("user_id, plan_key, amount_pesewas")
        .in("user_id", paidUserIds);
      if (contractError) {
        contractLookupFailed = true;
      } else {
        for (const contract of contracts ?? []) {
          if (typeof contract.user_id === "string" && typeof contract.plan_key === "string" &&
            Number.isSafeInteger(contract.amount_pesewas) && contract.amount_pesewas > 0) {
            contractAmounts.set(contract.user_id, {
              plan_key: contract.plan_key,
              amount_pesewas: contract.amount_pesewas,
            });
          }
        }
      }
    }

    const { mrr, incomplete: mrrIncomplete } = calculateSubscriptionMrr(
      paidRows.map((row) => ({
        userId: typeof row.user_id === "string" ? row.user_id : null,
        plan: row.plan,
        billingCycle: row.billing_cycle,
      })),
      planPrices,
      contractAmounts,
      contractLookupFailed,
    );

    return {
      totalSubscriptions: rows.length,
      freeCount,
      budgetCount,
      smeCount,
      trialCount,
      trialsExpiringSoonCount,
      paidActiveCount,
      mrr,
      projectedArr: mrr * 12,
      mrrIncomplete,
    };
  } catch {
    return { ...ZERO_METRICS, mrrIncomplete: true };
  }
});

export async function fetchSubscriptionMetrics(): Promise<SubscriptionMetrics> {
  await requireAdminActionUser();
  return loadSubscriptionMetrics();
}

export async function fetchTierDistribution(): Promise<TierDistribution> {
  await requireAdminActionUser();
  const metrics = await fetchSubscriptionMetrics();
  if (metrics.totalSubscriptions === 0) return [];

  const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"];
  return [
    { name: "Free", value: metrics.freeCount, fill: colors[0] },
    { name: "Budget", value: metrics.budgetCount, fill: colors[1] },
    { name: "SME", value: metrics.smeCount, fill: colors[2] },
  ].filter((d) => d.value > 0);
}

export async function fetchSubscriptionActivityLog(
  page = 1,
  perPage = 20,
  eventTypeFilter?: string
): Promise<{ entries: SubscriptionActivityEntry[]; total: number }> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();

    let query = admin
      .from("subscription_activity_log")
      .select(
        "id, user_id, event_type, from_tier, to_tier, from_status, to_status, metadata, created_at",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range((page - 1) * perPage, page * perPage - 1);

    if (eventTypeFilter && eventTypeFilter !== "all") {
      query = query.eq("event_type", eventTypeFilter);
    }

    const { data, count } = await query;
    const userIds = [...new Set((data ?? []).map((r) => r.user_id))];

    const userMap = new Map<string, { name: string | null; email: string | null }>();
    if (userIds.length > 0) {
      try {
        await Promise.all(
          userIds.map(async (uid) => {
            const { data: authData } = await admin.auth.admin.getUserById(uid);
            const u = authData?.user;
            if (!u) return;
            const meta = u.user_metadata as Record<string, unknown> | undefined;
            const name =
              (meta?.full_name as string) ??
              (meta?.name as string) ??
              (u.phone ? u.phone : null);
            userMap.set(u.id, { name, email: u.email ?? null });
          })
        );
      } catch {
        // Auth fetch failed — continue without user names
      }
    }

    const entries: SubscriptionActivityEntry[] = (data ?? []).map((r) => {
      const user = userMap.get(r.user_id);
      return {
        id: r.id,
        userId: r.user_id,
        userName: user?.name ?? null,
        userEmail: user?.email ?? null,
        eventType: r.event_type,
        fromTier: r.from_tier,
        toTier: r.to_tier,
        fromStatus: r.from_status,
        toStatus: r.to_status,
        createdAt: r.created_at,
        metadata: (r.metadata as Record<string, unknown>) ?? null,
      };
    });

    return { entries, total: count ?? 0 };
  } catch {
    return { entries: [], total: 0 };
  }
}

export async function fetchSubscriptionActivityByDay(
  days = 30
): Promise<SubscriptionActivityByDay> {
  await requireAdminActionUser();
  try {
    const admin = createAdminClient();
    const start = new Date();
    start.setDate(start.getDate() - days);
    start.setHours(0, 0, 0, 0);

    const { data } = await admin
      .from("subscription_activity_log")
      .select("created_at")
      .gte("created_at", start.toISOString());

    const byDate = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      byDate.set(d.toISOString().slice(0, 10), 0);
    }

    for (const row of data ?? []) {
      const date = (row.created_at as string)?.slice(0, 10);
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
