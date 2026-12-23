export type PlanPriceCatalog = {
  budget: { monthlyPesewas: number; quarterlyPesewas: number; yearlyPesewas: number | null };
  sme: { monthlyPesewas: number; quarterlyPesewas: number; yearlyPesewas: number | null };
};

export type ContractedPrice = { plan_key: string; amount_pesewas: number };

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
    budget: { monthlyPesewas: 0, quarterlyPesewas: 0, yearlyPesewas: null },
    sme: { monthlyPesewas: 0, quarterlyPesewas: 0, yearlyPesewas: null },
  };
  const seen = new Set<string>();
  for (const raw of value.plans) {
    if (!isRecord(raw) || (raw.tier !== "budget" && raw.tier !== "sme") || seen.has(raw.tier)) {
      return null;
    }
    if (!isPrice(raw.monthly, `${raw.tier}_monthly`) || !isPrice(raw.quarterly, `${raw.tier}_quarterly`) ||
      (raw.yearly !== undefined && !isPrice(raw.yearly, `${raw.tier}_yearly`))) {
      return null;
    }
    seen.add(raw.tier);
    prices[raw.tier] = {
      monthlyPesewas: raw.monthly.amount_pesewas,
      quarterlyPesewas: raw.quarterly.amount_pesewas,
      yearlyPesewas: isPrice(raw.yearly, `${raw.tier}_yearly`) ? raw.yearly.amount_pesewas : null,
    };
  }
  return seen.size === 2 ? prices : null;
}

export function monthlyEquivalentRevenueGhs(
  plan: string,
  billingCycle: string | null | undefined,
  catalog: PlanPriceCatalog | null,
  contractedAmountPesewas?: number | null,
): number {
  if (plan !== "budget" && plan !== "sme") return 0;
  const months = billingCycle === "quarterly" ? 3 : billingCycle === "yearly" ? 12 : billingCycle === "monthly" ? 1 : null;
  if (months === null) return 0;
  const amountPesewas = typeof contractedAmountPesewas === "number" && Number.isSafeInteger(contractedAmountPesewas) && contractedAmountPesewas > 0
    ? contractedAmountPesewas
    : catalog === null
      ? null
      : billingCycle === "quarterly"
        ? catalog[plan].quarterlyPesewas
        : billingCycle === "yearly"
          ? catalog[plan].yearlyPesewas
          : catalog[plan].monthlyPesewas;
  const pricePesewas = amountPesewas === null ? null : amountPesewas / months;
  return pricePesewas === null ? 0 : pricePesewas / 100;
}

export function calculateSubscriptionMrr(
  rows: Array<{ userId: string | null; plan: string; billingCycle: string | null }>,
  catalog: PlanPriceCatalog | null,
  contractedPrices: ReadonlyMap<string, ContractedPrice>,
  contractLookupFailed = false,
): { mrr: number; incomplete: boolean } {
  let incomplete = contractLookupFailed;
  const mrr = rows.reduce((sum, row) => {
    const contract = row.userId ? contractedPrices.get(row.userId) : undefined;
    const contractMatchesCurrentPlan = contract?.plan_key === `${row.plan}_${row.billingCycle}` &&
      Number.isSafeInteger(contract.amount_pesewas) && contract.amount_pesewas > 0;
    if (!contractMatchesCurrentPlan) incomplete = true;
    return sum + monthlyEquivalentRevenueGhs(
      row.plan,
      row.billingCycle,
      catalog,
      contractMatchesCurrentPlan ? contract.amount_pesewas : null,
    );
  }, 0);
  return { mrr, incomplete };
}
