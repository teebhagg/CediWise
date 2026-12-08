import { describe, expect, it } from "vitest";
import {
  parseGRAResidentMonthlyPaye,
  parseLatestSSNITNoticeArticle,
  parseSSNITContributionRates,
  parseSSNITInsurableNotice,
} from "../../supabase/functions/tax-source-preview/parser";

const GRA_FIXTURE = `
  <h2>Monthly Income Tax Bands</h2><p>Year of Assessment 2026</p>
  <table><tr><th>Chargeable Income</th><th>Rate %</th></tr>
  <tr><td>First</td><td>588.00</td><td>–</td></tr>
  <tr><td>Next</td><td>80.00</td><td>5.00</td></tr>
  <tr><td>Next</td><td>100.00</td><td>10.00</td></tr>
  <tr><td>Next</td><td>2,900.00</td><td>17.50</td></tr>
  <tr><td>Next</td><td>16,000.00</td><td>25.00</td></tr>
  <tr><td>Next</td><td>30,332.00</td><td>30.00</td></tr>
  <tr><td>Exceeding</td><td>50,000.00</td><td>35.00</td></tr></table>
  <h2>Annual Income Tax Bands</h2><p>These rates took effect September 1st, 2026.</p>`;

describe("authorized tax source parsing", () => {
  it("reads all resident monthly GRA bands and the effective date", () => {
    expect(parseGRAResidentMonthlyPaye(GRA_FIXTURE)).toEqual({
      year: 2026,
      effectiveFrom: "2026-09-01",
      brackets: [
        { band_width: 588, rate: 0 },
        { band_width: 80, rate: 0.05 },
        { band_width: 100, rate: 0.1 },
        { band_width: 2900, rate: 0.175 },
        { band_width: 16000, rate: 0.25 },
        { band_width: 30332, rate: 0.3 },
        { band_width: null, rate: 0.35 },
      ],
    });
  });

  it("fails closed when the GRA table layout changes", () => {
    expect(() => parseGRAResidentMonthlyPaye(GRA_FIXTURE.replace("Exceeding", "Over"))).toThrow(/changed shape/);
  });

  it("rejects malformed rate cells and an inconsistent GRA top threshold", () => {
    expect(() => parseGRAResidentMonthlyPaye(GRA_FIXTURE.replace("5.00", "rate unavailable"))).toThrow(/invalid rate cell/);
    expect(() => parseGRAResidentMonthlyPaye(GRA_FIXTURE.replace("50,000.00", "49,999.99"))).toThrow(/failed validation/);
  });

  it("selects the first current SSNIT insurable-earnings notice link", () => {
    expect(parseLatestSSNITNoticeArticle(`
      <a href="/maximum-insurable-earning-increased/">Maximum Insurable Earning Increased</a>
      <a href="/maximum-and-minimum-insurable-earnings-for-2024/">Maximum and Minimum Insurable Earnings for 2024</a>
    `)).toBe("https://www.ssnit.org.gh/maximum-insurable-earning-increased/");
  });

  it("ignores lookalike SSNIT hosts", () => {
    expect(parseLatestSSNITNoticeArticle(`
      <a href="https://evilssnit.org.gh/fake/">Maximum and Minimum Insurable Earnings for 2027</a>
      <a href="https://www.ssnit.org.gh/notice/">Maximum and Minimum Insurable Earnings for 2026</a>
    `)).toBe("https://www.ssnit.org.gh/notice/");
  });

  it("extracts official SSNIT worker and employer rates", () => {
    expect(parseSSNITContributionRates("<p>Worker – 5.5% of workers’ basic salary Employer – 13% workers’ basic salary 2.5% is sent to the NHIA. The residual 5% is sent to the mandatory Second Tier Occupational Scheme.</p>"))
      .toEqual({ employeeRate: 0.055, employerRate: 0.13, nhifTransferRate: 0.025, employerTier2Rate: 0.05 });
  });

  it("extracts minimum and maximum SSNIT amounts from the official notice text", () => {
    expect(parseSSNITInsurableNotice(`Maximum and Minimum Insurable Earnings for 2026. The maximum insurable earning for 2026 has been increased from GHS 61,000.00 to GHS 69,000.00. The minimum insurable earning for 2026 has also been increased from GHS 539.19 to GHS 587.80. In effect, from 1 January 2026,the maximum and minimum contributions payable to SSNIT will be GHS 9,315.00 and GHS 79.40 respectively.`))
      .toEqual({ year: 2026, effectiveFrom: "2026-01-01", minimumEarnings: 587.8, maximumEarnings: 69000, maximumContribution: 9315, minimumContribution: 79.4 });
  });
});
