export type MobilePlanKey =
  | "budget_monthly"
  | "budget_quarterly"
  | "sme_monthly"
  | "sme_quarterly";

export type MobilePlanCatalogEntry = {
  tier: "budget" | "sme";
  name: string;
  description: string;
  features: string[];
  monthly: { plan_key: MobilePlanKey; amount_pesewas: number };
  quarterly: { plan_key: MobilePlanKey; amount_pesewas: number };
};

export type MobilePlanCatalog = {
  schema_version: 1;
  plans: MobilePlanCatalogEntry[];
};

const EXPECTED_PLAN_KEYS: Record<MobilePlanCatalogEntry["tier"], { monthly: MobilePlanKey; quarterly: MobilePlanKey }> = {
  budget: { monthly: "budget_monthly", quarterly: "budget_quarterly" },
  sme: { monthly: "sme_monthly", quarterly: "sme_quarterly" },
};
const SUPPORTED_PLAN_KEYS = new Set(Object.values(EXPECTED_PLAN_KEYS).flatMap((keys) => [keys.monthly, keys.quarterly]));

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrice(
  value: unknown,
  expectedPlanKey: MobilePlanKey,
): value is { plan_key: MobilePlanKey; amount_pesewas: number } {
  if (!isObject(value)) return false;
  return (
    value.plan_key === expectedPlanKey &&
    Number.isSafeInteger(value.amount_pesewas) &&
    (value.amount_pesewas as number) > 0
  );
}

function isCatalogEntry(value: unknown): value is MobilePlanCatalogEntry {
  if (!isObject(value)) return false;
  if (value.tier !== "budget" && value.tier !== "sme") return false;
  const keys = EXPECTED_PLAN_KEYS[value.tier];
  return (
    typeof value.name === "string" && value.name.trim().length > 0 &&
    typeof value.description === "string" && value.description.trim().length > 0 &&
    Array.isArray(value.features) && value.features.length > 0 &&
    value.features.every((feature) => typeof feature === "string" && feature.trim().length > 0) &&
    isPrice(value.monthly, keys.monthly) &&
    isPrice(value.quarterly, keys.quarterly)
  );
}

/** Reject unsupported schema revisions and any catalog whose keys could misprice checkout. */
export function parseMobilePlanCatalog(value: unknown): MobilePlanCatalog | null {
  if (!isObject(value) || value.schema_version !== 1 || !Array.isArray(value.plans)) {
    return null;
  }
  if (value.plans.length !== 2 || !value.plans.every(isCatalogEntry)) return null;
  const tiers = value.plans.map((plan) => plan.tier);
  if (new Set(tiers).size !== 2 || !tiers.includes("budget") || !tiers.includes("sme")) {
    return null;
  }
  return value as unknown as MobilePlanCatalog;
}

type ChargeQuote = {
  ok?: unknown;
  kind?: unknown;
  plan_key?: unknown;
  amount_pesewas?: unknown;
  amount_ghs?: unknown;
};

/** Only a fresh, chargeable quote for the requested plan may open checkout. */
export function isChargeQuoteCompatible(value: unknown, requestedPlanKey: string): boolean {
  if (!isObject(value)) return false;
  const quote = value as ChargeQuote;
  if (
    !SUPPORTED_PLAN_KEYS.has(requestedPlanKey as MobilePlanKey) ||
    quote.ok !== true ||
    (quote.kind !== "immediate_full" && quote.kind !== "immediate_proration") ||
    quote.plan_key !== requestedPlanKey ||
    !Number.isSafeInteger(quote.amount_pesewas) ||
    (quote.amount_pesewas as number) <= 0 ||
    !Number.isSafeInteger(quote.amount_ghs) ||
    (quote.amount_ghs as number) <= 0
  ) {
    return false;
  }

  // The quote contract rounds a pesewa proration to whole GHS for Paystack.
  return Math.round((quote.amount_pesewas as number) / 100) === (quote.amount_ghs as number);
}

export function formatMobilePlanPrice(amountPesewas: number): string {
  return `GHS ${(amountPesewas / 100).toLocaleString("en-GH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Bundled fallback amounts (pesewas), used only when the server catalog cannot be
 * loaded. Mirrors supabase/functions/_shared/plans.ts; a test guards the match.
 */
export const BUNDLED_PLAN_PESEWAS = {
  budget: { monthly: 1500, quarterly: 3900 },
  sme: { monthly: 2500, quarterly: 6500 },
} as const;

export type BundledPlanTier = keyof typeof BUNDLED_PLAN_PESEWAS;
export type BundledBillingCycle = keyof (typeof BUNDLED_PLAN_PESEWAS)["budget"];

/** Display string for the bundled fallback price, e.g. "GHS 15". */
export function bundledPlanPrice(tier: BundledPlanTier, cycle: BundledBillingCycle): string {
  return formatMobilePlanPrice(BUNDLED_PLAN_PESEWAS[tier][cycle]);
}
