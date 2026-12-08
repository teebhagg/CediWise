import { describe, expect, it } from "vitest";
import {
  FALLBACK_PLAN_PRICE_CATALOG,
  monthlyEquivalentRevenueGhs,
  parsePlanPriceCatalog,
} from "./planCatalog";

const catalog = {
  schema_version: 1,
  plans: [
    { tier: "budget", monthly: { plan_key: "budget_monthly", amount_pesewas: 1500 }, quarterly: { plan_key: "budget_quarterly", amount_pesewas: 3900 } },
    { tier: "sme", monthly: { plan_key: "sme_monthly", amount_pesewas: 2500 }, quarterly: { plan_key: "sme_quarterly", amount_pesewas: 6500 } },
  ],
};

describe("dashboard pricing catalog", () => {
  it("accepts the supported edge catalog and keeps existing fallback prices", () => {
    expect(parsePlanPriceCatalog(catalog)).toEqual(FALLBACK_PLAN_PRICE_CATALOG);
  });

  it("rejects malformed or mismatched catalog entries", () => {
    expect(parsePlanPriceCatalog({ ...catalog, schema_version: 2 })).toBeNull();
    expect(parsePlanPriceCatalog({ ...catalog, plans: catalog.plans.slice(0, 1) })).toBeNull();
    expect(parsePlanPriceCatalog({
      ...catalog,
      plans: [
        { ...catalog.plans[0], quarterly: { ...catalog.plans[0].quarterly, plan_key: "sme_quarterly" } },
        catalog.plans[1],
      ],
    })).toBeNull();
  });

  it("normalizes quarterly subscriptions to monthly-equivalent GHS", () => {
    const dynamic = parsePlanPriceCatalog(catalog)!;
    expect(monthlyEquivalentRevenueGhs("budget", "monthly", dynamic)).toBe(15);
    expect(monthlyEquivalentRevenueGhs("budget", "quarterly", dynamic)).toBe(13);
    expect(monthlyEquivalentRevenueGhs("sme", "quarterly", dynamic)).toBeCloseTo(65 / 3);
    expect(monthlyEquivalentRevenueGhs("unknown", "monthly", dynamic)).toBe(0);
  });
});
