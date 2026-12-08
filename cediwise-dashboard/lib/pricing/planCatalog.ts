import { TIER_PRICES, TIER_QUARTERLY_PRICES } from "@/lib/constants/pricing";

export type PlanPriceCatalog = {
  budget: { monthlyPesewas: number; quarterlyPesewas: number };
  sme: { monthlyPesewas: number; quarterlyPesewas: number };
};

export const FALLBACK_PLAN_PRICE_CATALOG: PlanPriceCatalog = {
  budget: { monthlyPesewas: TIER_PRICES.budget * 100, quarterlyPesewas: TIER_QUARTERLY_PRICES.budget * 100 },
  sme: { monthlyPesewas: TIER_PRICES.sme * 100, quarterlyPesewas: TIER_QUARTERLY_PRICES.sme * 100 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrice(value: unknown, expectedKey: string): value is { amount_pesewas: number } {
  return (
    isRecord(value) &&
    value.plan_key === expectedKey &&
    Number.isSafeInteger(value.amount_pesewas) &&
    (value.amount_pesewas as number) > 0
  );
}

export function parsePlanPriceCatalog(value: unknown): PlanPriceCatalog | null {
  if (!isRecord(value) || value.schema_version !== 1 || !Array.isArray(value.plans) || value.plans.length !== 2) {
    return null;
  }

  const prices: PlanPriceCatalog = {
    budget: { monthlyPesewas: 0, quarterlyPesewas: 0 },
    sme: { monthlyPesewas: 0, quarterlyPesewas: 0 },
  };
  const seen = new Set<string>();
  for (const raw of value.plans) {
    if (!isRecord(raw) || (raw.tier !== "budget" && raw.tier !== "sme") || seen.has(raw.tier)) {
      return null;
    }
    if (!isPrice(raw.monthly, `${raw.tier}_monthly`) || !isPrice(raw.quarterly, `${raw.tier}_quarterly`)) {
      return null;
    }
    seen.add(raw.tier);
    prices[raw.tier] = {
      monthlyPesewas: raw.monthly.amount_pesewas,
      quarterlyPesewas: raw.quarterly.amount_pesewas,
    };
  }
  return seen.size === 2 ? prices : null;
}

export function monthlyEquivalentRevenueGhs(
  plan: string,
  billingCycle: string | null | undefined,
  catalog: PlanPriceCatalog,
): number {
  if (plan !== "budget" && plan !== "sme") return 0;
  const pricePesewas = billingCycle === "quarterly"
    ? catalog[plan].quarterlyPesewas / 3
    : catalog[plan].monthlyPesewas;
  return pricePesewas / 100;
}
