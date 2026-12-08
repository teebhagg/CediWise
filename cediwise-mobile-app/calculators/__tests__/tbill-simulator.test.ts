import {
  annualRateFractionFromPercent,
  assessTbillRate,
  calculateTbillProjection,
  isValidTbillInput,
  parseTbillDecimal,
} from "../tbill-simulator";

describe("T-Bill input parsing", () => {
  it("accepts valid decimal grouping and rejects malformed or blank input", () => {
    expect(parseTbillDecimal("1,234.50")).toBe(1234.5);
    expect(parseTbillDecimal("0")).toBe(0);
    expect(parseTbillDecimal(" ")).toBeNull();
    expect(parseTbillDecimal("1,2,3")).toBeNull();
    expect(parseTbillDecimal("0x20")).toBeNull();
    expect(parseTbillDecimal("Infinity")).toBeNull();
  });

  it("converts valid percentage values to fractions, including zero", () => {
    expect(annualRateFractionFromPercent(0)).toBe(0);
    expect(annualRateFractionFromPercent(9.5)).toBe(0.095);
    expect(annualRateFractionFromPercent(100)).toBe(1);
    expect(annualRateFractionFromPercent(100.01)).toBeNull();
  });
});

describe("calculateTbillProjection", () => {
  it("calculates interest for 91-day T-Bill", () => {
    const result = calculateTbillProjection({
      principal: 10000,
      annualRate: 0.25,
      tenorDays: 91,
    });
    expect(result).toEqual({
      principal: 10000,
      interestEarned: 623.29,
      maturityAmount: 10623.29,
      tenorDays: 91,
      annualRate: 0.25,
    });
  });

  it("does not return a projection for invalid principals", () => {
    for (const principal of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(calculateTbillProjection({ principal, annualRate: 0.25, tenorDays: 91 })).toBeNull();
    }
  });

  it("rejects unsupported tenors and invalid annual rates", () => {
    for (const tenorDays of [90, 91.5, 365]) {
      expect(isValidTbillInput({ principal: 100, annualRate: 0.25, tenorDays })).toBe(false);
    }
    for (const annualRate of [-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isValidTbillInput({ principal: 100, annualRate, tenorDays: 91 })).toBe(false);
    }
  });

  it("rejects a finite input whose projection overflows", () => {
    const result = calculateTbillProjection({
      principal: Number.MAX_VALUE,
      annualRate: 1,
      tenorDays: 364,
    });
    expect(result).toBeNull();
  });
});

describe("assessTbillRate", () => {
  const now = new Date("2026-11-29T12:00:00.000Z");
  const validRate = {
    tenor: "91-day",
    rate: 9.5,
    source_name: "Bank of Ghana",
    source_url: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates/",
    issue_date: "2026-11-15",
    rate_basis: "interest_rate",
  };

  it("accepts a rate through the 14-day freshness boundary", () => {
    expect(assessTbillRate(validRate, 91, now)).toEqual({
      status: "fresh",
      annualRatePercent: 9.5,
      issueDate: "2026-11-15",
      sourceUrl: validRate.source_url,
    });
  });

  it("classifies expired and future-dated rates as stale", () => {
    expect(assessTbillRate({ ...validRate, issue_date: "2026-11-14" }, 91, now)).toEqual({
      status: "stale",
      reason: "expired",
    });
    expect(assessTbillRate({ ...validRate, issue_date: "2026-11-30" }, 91, now)).toEqual({
      status: "stale",
      reason: "future",
    });
  });

  it("treats missing and invalid provenance as unavailable or stale", () => {
    expect(assessTbillRate(null, 91, now)).toEqual({ status: "unavailable", reason: "missing" });
    const invalidRows = [
      {},
      { ...validRate, rate: "" },
      { ...validRate, tenor: "182-day" },
      { ...validRate, rate: "not-a-rate" },
      { ...validRate, rate: 100.01 },
      { ...validRate, source_name: "Unknown" },
      { ...validRate, rate_basis: "discount_rate" },
      { ...validRate, source_url: "http://www.bog.gov.gh/rates" },
      { ...validRate, source_url: "https://bog.gov.gh.evil.example/rates" },
      { ...validRate, source_url: "https://www.bog.gov.gh/" },
      { ...validRate, source_url: "https://user:pass@www.bog.gov.gh/rates" },
      { ...validRate, source_url: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates//" },
      { ...validRate, source_url: "https://www.bog.gov.gh/wp-content/uploads/2026/11/auctresults.pdf/" },
      { ...validRate, source_url: "https://www.bog.gov.gh/wp-content/uploads/2026/11/files/AuctResults.pdf" },
      { ...validRate, issue_date: null },
      { ...validRate, issue_date: "2026-02-30" },
    ];
    for (const row of invalidRows) {
      expect(assessTbillRate(row, 91, now)).toEqual({ status: "stale", reason: "invalid" });
    }
  });

  it("rejects an invalid clock value", () => {
    expect(assessTbillRate(validRate, 91, new Date(Number.NaN))).toEqual({
      status: "stale",
      reason: "invalid",
    });
  });
});
