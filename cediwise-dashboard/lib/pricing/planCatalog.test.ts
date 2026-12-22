import { describe, expect, it } from "vitest";
import {
  calculateSubscriptionMrr,
  monthlyEquivalentRevenueGhs,
  parsePlanPriceCatalog,
} from "./planCatalog";

const catalog = {
  schema_version: 1,
  plans: [
    { tier: "budget", monthly: { plan_key: "budget_monthly", amount_pesewas: 1500 }, quarterly: { plan_key: "budget_quarterly", amount_pesewas: 3900 }, yearly: { plan_key: "budget_yearly", amount_pesewas: 19000 } },
    { tier: "sme", monthly: { plan_key: "sme_monthly", amount_pesewas: 2500 }, quarterly: { plan_key: "sme_quarterly", amount_pesewas: 6500 }, yearly: { plan_key: "sme_yearly", amount_pesewas: 29000 } },
  ],
};

describe("dashboard pricing catalog", () => {
  it("accepts the supported edge catalog", () => {
    expect(parsePlanPriceCatalog(catalog)).toEqual({
      budget: { monthlyPesewas: 1500, quarterlyPesewas: 3900, yearlyPesewas: 19000 },
      sme: { monthlyPesewas: 2500, quarterlyPesewas: 6500, yearlyPesewas: 29000 },
    });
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
    expect(monthlyEquivalentRevenueGhs("budget", "yearly", dynamic)).toBeCloseTo(190 / 12);
    expect(monthlyEquivalentRevenueGhs("sme", "yearly", dynamic)).toBeCloseTo(290 / 12);
    expect(monthlyEquivalentRevenueGhs("unknown", "monthly", dynamic)).toBe(0);
  });

  it("reports annual MRR as unavailable when the catalog has no annual price", () => {
    const legacy = parsePlanPriceCatalog({
      schema_version: 1,
      plans: [
        { tier: "budget", monthly: catalog.plans[0].monthly, quarterly: catalog.plans[0].quarterly },
        { tier: "sme", monthly: catalog.plans[1].monthly, quarterly: catalog.plans[1].quarterly },
      ],
    })!;
    expect(monthlyEquivalentRevenueGhs("budget", "yearly", legacy)).toBe(0);
  });

  it("uses verified contracted amounts instead of current catalog prices", () => {
    const dynamic = parsePlanPriceCatalog(catalog);
    expect(monthlyEquivalentRevenueGhs("sme", "monthly", dynamic, 1900)).toBe(19);
    expect(monthlyEquivalentRevenueGhs("sme", "yearly", dynamic, 24000)).toBe(20);
  });

  it("does not fabricate MRR when neither a server catalog nor contract evidence exists", () => {
    expect(monthlyEquivalentRevenueGhs("sme", "yearly", null)).toBe(0);
    expect(monthlyEquivalentRevenueGhs("sme", "yearly", null, 24000)).toBe(20);
  });

  it("reports contracted MRR as complete and catalog-based MRR as estimated", () => {
    const dynamic = parsePlanPriceCatalog(catalog);
    const rows = [
      { userId: "legacy-sme", plan: "sme", billingCycle: "monthly" },
      { userId: "new-budget", plan: "budget", billingCycle: "yearly" },
    ];
    const result = calculateSubscriptionMrr(rows, dynamic, new Map([
      ["legacy-sme", { plan_key: "sme_monthly", amount_pesewas: 1900 }],
    ]));
    expect(result.mrr).toBeCloseTo(19 + 190 / 12);
    expect(result.incomplete).toBe(true);
  });

  it("can calculate complete MRR from verified contracts without a catalog", () => {
    const result = calculateSubscriptionMrr(
      [{ userId: "sme", plan: "sme", billingCycle: "yearly" }],
      null,
      new Map([["sme", { plan_key: "sme_yearly", amount_pesewas: 24000 }]]),
    );
    expect(result).toEqual({ mrr: 20, incomplete: false });
  });

  it("marks missing contract reads and absent catalog prices incomplete", () => {
    expect(calculateSubscriptionMrr(
      [{ userId: "sme", plan: "sme", billingCycle: "yearly" }],
      null,
      new Map(),
    )).toEqual({ mrr: 0, incomplete: true });
    expect(calculateSubscriptionMrr([], null, new Map(), true)).toEqual({ mrr: 0, incomplete: true });
  });
});
