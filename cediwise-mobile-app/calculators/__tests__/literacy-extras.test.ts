import { estimateShareReturn, estimateVat, parseCediAmount, parseShareCount } from "../literacy-extras";

describe("financial literacy input parsers", () => {
  it.each([["1,234.56", 1234.56], [".5", 0.5], ["0", 0]])("parses valid cedi amount %s", (value, expected) => {
    expect(parseCediAmount(value as string)).toBe(expected);
  });

  it.each(["", "1,25", ",", "0x10", "1e3", "1.234", "-1", "9,99,999", "1,000,000,000.01", "999999999999999999999999999999"]) ("rejects invalid cedi amount %s", (value) => {
    expect(parseCediAmount(value)).toBeNull();
  });

  it.each([["1,000", 1000], ["4", 4]])("parses whole share count %s", (value, expected) => {
    expect(parseShareCount(value as string)).toBe(expected);
  });

  it.each(["", "1.5", "0", "1,25", "1e3", "9007199254740992"]) ("rejects invalid share count %s", (value) => {
    expect(parseShareCount(value)).toBeNull();
  });
});

describe("estimateVat", () => {
  it("computes 15% VAT and both 2.5% levies on the same sales and purchase bases", () => {
    expect(estimateVat({ taxableSales: 50000, eligiblePurchases: 30000 })).toEqual({
      outputVat: 7500, outputNhil: 1250, outputGetfund: 1250, outputTotal: 10000,
      inputVat: 4500, inputNhil: 750, inputGetfund: 750, inputTotal: 6000,
      net: 4000, status: "payable",
    });
  });

  it("reports excess eligible input tax as a credit rather than a refund", () => {
    expect(estimateVat({ taxableSales: 0, eligiblePurchases: 100 })).toMatchObject({ net: -20, status: "input-credit" });
  });

  it("reports zero liability when eligible sales and purchases match", () => {
    expect(estimateVat({ taxableSales: 25, eligiblePurchases: 25 })?.status).toBe("zero");
  });

  it("rounds tax lines to the nearest pesewa using half-up arithmetic", () => {
    expect(estimateVat({ taxableSales: 13.7, eligiblePurchases: 0 })?.outputVat).toBe(2.06);
  });

  it("rejects amounts that cannot be represented safely in pesewas", () => {
    expect(estimateVat({ taxableSales: 1e307, eligiblePurchases: 0 })).toBeNull();
    expect(estimateVat({ taxableSales: 1_000_000_000.01, eligiblePurchases: 0 })).toBeNull();
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid taxable sales %s", (taxableSales) => {
    expect(estimateVat({ taxableSales, eligiblePurchases: 0 })).toBeNull();
  });
});

describe("estimateShareReturn", () => {
  it("includes dividends and reports a gross return without annualizing", () => {
    expect(estimateShareReturn({ shares: 500, purchasePricePerShare: 1.5, salePricePerShare: 2.2, dividendPerShare: 0.3 })).toEqual({
      purchaseCost: 750, saleProceeds: 1100, dividends: 150, grossGain: 500, returnPercent: 500 / 750 * 100,
    });
  });

  it("handles a loss and no dividends", () => {
    expect(estimateShareReturn({ shares: 10, purchasePricePerShare: 4, salePricePerShare: 3, dividendPerShare: 0 })).toMatchObject({ grossGain: -10, returnPercent: -25 });
  });

  it("rejects a purchase total that rounds below one pesewa", () => {
    expect(estimateShareReturn({ shares: 1, purchasePricePerShare: 0.001, salePricePerShare: 1, dividendPerShare: 0 })).toBeNull();
  });

  it("rejects products that overflow safe pesewa precision", () => {
    expect(estimateShareReturn({ shares: 10, purchasePricePerShare: 1e307, salePricePerShare: 1, dividendPerShare: 0 })).toBeNull();
    expect(estimateShareReturn({ shares: 8_000_000, purchasePricePerShare: 0.01, salePricePerShare: 10_000_000, dividendPerShare: 10_000_000 })).toBeNull();
    expect(estimateShareReturn({ shares: 4_503_599_627_370_495, purchasePricePerShare: 0.01, salePricePerShare: 0.02, dividendPerShare: 0 })).toBeNull();
  });

  it.each([
    { shares: 0, purchasePricePerShare: 1, salePricePerShare: 1, dividendPerShare: 0 },
    { shares: 1.5, purchasePricePerShare: 1, salePricePerShare: 1, dividendPerShare: 0 },
    { shares: Number.MAX_SAFE_INTEGER + 1, purchasePricePerShare: 1, salePricePerShare: 1, dividendPerShare: 0 },
    { shares: 1, purchasePricePerShare: 0, salePricePerShare: 1, dividendPerShare: 0 },
    { shares: 1, purchasePricePerShare: 1, salePricePerShare: -1, dividendPerShare: 0 },
  ])("rejects invalid share inputs %#", (input) => {
    expect(estimateShareReturn(input)).toBeNull();
  });
});
