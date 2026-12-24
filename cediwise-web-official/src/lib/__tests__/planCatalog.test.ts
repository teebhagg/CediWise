import { describe, expect, it } from "vitest";
import {
  BUNDLED_PLAN_PRICES,
  formatPlanPrice,
  parsePublishedPlanPrices,
  savingPercent,
} from "@/lib/planCatalog";

const catalog = {
  schema_version: 1,
  plans: [
    {
      tier: "budget",
      monthly: { plan_key: "budget_monthly", amount_pesewas: 1900 },
      quarterly: { plan_key: "budget_quarterly", amount_pesewas: 4900 },
      yearly: { plan_key: "budget_yearly", amount_pesewas: 19000 },
    },
    {
      tier: "sme",
      monthly: { plan_key: "sme_monthly", amount_pesewas: 2900 },
      quarterly: { plan_key: "sme_quarterly", amount_pesewas: 7500 },
      yearly: { plan_key: "sme_yearly", amount_pesewas: 29000 },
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

  it("formats GHS and recomputes savings from the published values", () => {
    expect(formatPlanPrice(3900)).toBe("GH¢ 39");
    expect(formatPlanPrice(1050)).toBe("GH¢ 10.5");
    expect(savingPercent(1900, 4900, 3)).toBe(14);
    expect(savingPercent(1900, 19000, 12)).toBe(17);
    expect(savingPercent(0, 4900, 3)).toBe(0);
  });
});
