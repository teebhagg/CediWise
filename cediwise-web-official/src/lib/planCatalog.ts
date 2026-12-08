export type PublishedPlanPrices = {
  budget: { monthlyPesewas: number; quarterlyPesewas: number };
  sme: { monthlyPesewas: number; quarterlyPesewas: number };
};

export const BUNDLED_PLAN_PRICES: PublishedPlanPrices = {
  budget: { monthlyPesewas: 1500, quarterlyPesewas: 3900 },
  sme: { monthlyPesewas: 2500, quarterlyPesewas: 6500 },
};

type CatalogPrice = { plan_key: string; amount_pesewas: number };
type CatalogEntry = {
  tier: "budget" | "sme";
  monthly: CatalogPrice;
  quarterly: CatalogPrice;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCatalogPrice(value: unknown, expectedKey: string): value is CatalogPrice {
  return (
    isRecord(value) &&
    value.plan_key === expectedKey &&
    Number.isSafeInteger(value.amount_pesewas) &&
    (value.amount_pesewas as number) > 0
  );
}

function isCatalogEntry(value: unknown): value is CatalogEntry {
  if (!isRecord(value) || (value.tier !== "budget" && value.tier !== "sme")) {
    return false;
  }
  return (
    isCatalogPrice(value.monthly, `${value.tier}_monthly`) &&
    isCatalogPrice(value.quarterly, `${value.tier}_quarterly`)
  );
}

export function parsePublishedPlanPrices(value: unknown): PublishedPlanPrices | null {
  if (!isRecord(value) || value.schema_version !== 1 || !Array.isArray(value.plans)) {
    return null;
  }
  if (value.plans.length !== 2 || !value.plans.every(isCatalogEntry)) return null;
  const entries = value.plans as CatalogEntry[];
  const budget = entries.find((entry) => entry.tier === "budget");
  const sme = entries.find((entry) => entry.tier === "sme");
  if (!budget || !sme) return null;

  return {
    budget: {
      monthlyPesewas: budget.monthly.amount_pesewas,
      quarterlyPesewas: budget.quarterly.amount_pesewas,
    },
    sme: {
      monthlyPesewas: sme.monthly.amount_pesewas,
      quarterlyPesewas: sme.quarterly.amount_pesewas,
    },
  };
}

export function formatPlanPrice(amountPesewas: number): string {
  return `GH¢ ${new Intl.NumberFormat("en-GH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amountPesewas / 100)}`;
}

export function quarterlySavingPercent(monthlyPesewas: number, quarterlyPesewas: number): number {
  if (monthlyPesewas <= 0 || quarterlyPesewas <= 0) return 0;
  return Math.max(0, Math.round((1 - quarterlyPesewas / (monthlyPesewas * 3)) * 100));
}
