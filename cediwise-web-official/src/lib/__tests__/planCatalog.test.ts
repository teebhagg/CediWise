import { describe, expect, it } from "vitest";
import {
  BUNDLED_PLAN_PRICES,
  formatPlanPrice,
  parsePublishedPlanPrices,
  quarterlySavingPercent,
} from "@/lib/planCatalog";

const catalog = {
  schema_version: 1,
  plans: [
    {
      tier: "budget",
      monthly: { plan_key: "budget_monthly", amount_pesewas: 1500 },
      quarterly: { plan_key: "budget_quarterly", amount_pesewas: 3900 },
    },
    {
      tier: "sme",
      monthly: { plan_key: "sme_monthly", amount_pesewas: 2500 },
      quarterly: { plan_key: "sme_quarterly", amount_pesewas: 6500 },
    },
  ],
} as const;

describe("public plan price catalog", () => {
  it("accepts the supported catalog and maps only prices for display", () => {
    expect(parsePublishedPlanPrices(catalog)).toEqual(BUNDLED_PLAN_PRICES);
  });

  it("rejects unknown schema, incomplete tiers, mismatched keys and invalid amounts", () => {
    expect(parsePublishedPlanPrices({ ...catalog, schema_version: 2 })).toBeNull();
    expect(parsePublishedPlanPrices({ ...catalog, plans: catalog.plans.slice(0, 1) })).toBeNull();
    expect(parsePublishedPlanPrices({
      ...catalog,
      plans: [
        { ...catalog.plans[0], monthly: { ...catalog.plans[0].monthly, plan_key: "sme_monthly" } },
        catalog.plans[1],
      ],
    })).toBeNull();
    expect(parsePublishedPlanPrices({
      ...catalog,
      plans: [
        { ...catalog.plans[0], quarterly: { ...catalog.plans[0].quarterly, amount_pesewas: 0 } },
        catalog.plans[1],
      ],
    })).toBeNull();
  });

  it("formats GHS and recomputes quarterly savings from the published values", () => {
    expect(formatPlanPrice(3900)).toBe("GH¢ 39");
    expect(formatPlanPrice(1050)).toBe("GH¢ 10.5");
    expect(quarterlySavingPercent(1500, 3900)).toBe(13);
    expect(quarterlySavingPercent(0, 3900)).toBe(0);
  });
});
