import {
  isChargeQuoteCompatible,
  parseMobilePlanCatalog,
  type MobilePlanCatalog,
} from "../planCatalog";

const catalog: MobilePlanCatalog = {
  schema_version: 1,
  plans: [
    {
      tier: "budget",
      name: "Smart Budget",
      description: "Budgeting, debt & insights",
      features: ["Everything in Free"],
      monthly: { plan_key: "budget_monthly", amount_pesewas: 1900 },
      quarterly: { plan_key: "budget_quarterly", amount_pesewas: 4900 },
      yearly: { plan_key: "budget_yearly", amount_pesewas: 19000 },
    },
    {
      tier: "sme",
      name: "SME Ledger",
      description: "Business finance suite",
      features: ["Everything in Smart Budget"],
      monthly: { plan_key: "sme_monthly", amount_pesewas: 2900 },
      quarterly: { plan_key: "sme_quarterly", amount_pesewas: 7500 },
      yearly: { plan_key: "sme_yearly", amount_pesewas: 29000 },
    },
  ],
};

describe("mobile plan catalog contract", () => {
  it("accepts the supported schema with both tiers and matching plan keys", () => {
    expect(parseMobilePlanCatalog(catalog)).toEqual(catalog);
  });

  it("rejects unknown schema versions, duplicate tiers and mismatched plan keys", () => {
    expect(parseMobilePlanCatalog({ ...catalog, schema_version: 2 })).toBeNull();
    expect(parseMobilePlanCatalog({ ...catalog, plans: [catalog.plans[0], catalog.plans[0]] })).toBeNull();
    expect(parseMobilePlanCatalog({
      ...catalog,
      plans: [
        { ...catalog.plans[0], quarterly: { ...catalog.plans[0].quarterly, plan_key: "sme_quarterly" } },
        catalog.plans[1],
      ],
    })).toBeNull();
  });

  it("rejects missing copy and invalid amounts so the app keeps its bundled catalog", () => {
    expect(parseMobilePlanCatalog({ ...catalog, plans: catalog.plans.slice(0, 1) })).toBeNull();
    expect(parseMobilePlanCatalog({
      ...catalog,
      plans: [{ ...catalog.plans[0], monthly: { ...catalog.plans[0].monthly, amount_pesewas: 0 } }, catalog.plans[1]],
    })).toBeNull();
    expect(parseMobilePlanCatalog({
      ...catalog,
      plans: [{ ...catalog.plans[0], features: [""] }, catalog.plans[1]],
    })).toBeNull();
  });

  it("accepts a chargeable quote only for the selected plan with a matching rounded amount", () => {
    const quote = {
      ok: true,
      kind: "immediate_full",
      plan_key: "budget_quarterly",
      amount_pesewas: 3900,
      amount_ghs: 39,
    };
    expect(isChargeQuoteCompatible(quote, "budget_quarterly")).toBe(true);
    expect(isChargeQuoteCompatible({ ...quote, plan_key: "sme_quarterly" }, "budget_quarterly")).toBe(false);
    expect(isChargeQuoteCompatible({ ...quote, amount_ghs: 49 }, "budget_quarterly")).toBe(false);
    expect(isChargeQuoteCompatible({ ...quote, kind: "deferred_cadence" }, "budget_quarterly")).toBe(false);
  });

  it("accepts the server's whole-cedi proration rounding contract", () => {
    expect(isChargeQuoteCompatible({
      ok: true,
      kind: "immediate_proration",
      plan_key: "sme_monthly",
      amount_pesewas: 1100,
      amount_ghs: 11,
    }, "sme_monthly")).toBe(true);
  });

  it("preserves exact fractional grandfathered renewal amounts", () => {
    expect(isChargeQuoteCompatible({
      ok: true,
      kind: "immediate_full",
      plan_key: "sme_monthly",
      amount_pesewas: 1950,
      amount_ghs: 19.5,
    }, "sme_monthly")).toBe(true);
  });
});
