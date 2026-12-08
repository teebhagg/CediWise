import { describe, expect, it } from "vitest";
import { parseTbillRateInput } from "./tbillRateValidation";

const now = new Date("2026-11-29T12:00:00.000Z");
const validInput = {
  tenor: "91-day",
  rate: 9.5,
  issueDate: "2026-11-23",
  sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates",
};

describe("validateTbillRateInput", () => {
  it("accepts a supported BoG interest-rate entry", () => {
    expect(parseTbillRateInput(validInput, now)).toEqual({ ok: true, value: validInput });
    expect(parseTbillRateInput({
      ...validInput,
      sourceUrl: "https://www.bog.gov.gh:443/treasury-and-the-markets/treasury-bill-rates/",
    }, now)).toMatchObject({
      ok: true,
      value: { sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates" },
    });
    expect(parseTbillRateInput(null, now)).toEqual({ ok: false, error: "Enter a valid T-Bill rate entry." });
  });

  it("rejects unsupported tenors and rates outside the accepted range", () => {
    expect(parseTbillRateInput({ ...validInput, tenor: "30-day" }, now)).toMatchObject({ ok: false, error: expect.stringContaining("supported tenor") });
    for (const rate of [-0.01, 100.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(parseTbillRateInput({ ...validInput, rate }, now)).toMatchObject({ ok: false, error: expect.stringContaining("Rate must") });
    }
  });

  it("rejects malformed and future issue dates", () => {
    expect(parseTbillRateInput({ ...validInput, issueDate: "2026-02-30" }, now)).toMatchObject({ ok: false, error: expect.stringContaining("valid BoG issue date") });
    expect(parseTbillRateInput({ ...validInput, issueDate: "0000-01-01" }, now)).toMatchObject({ ok: false, error: expect.stringContaining("valid BoG issue date") });
    expect(parseTbillRateInput({ ...validInput, issueDate: "2026-11-30" }, now)).toMatchObject({ ok: false, error: expect.stringContaining("future") });
    expect(parseTbillRateInput(validInput, new Date(Number.NaN))).toMatchObject({ ok: false, error: expect.stringContaining("Could not validate") });
  });

  it("requires HTTPS on the exact official BoG host", () => {
    const invalidUrls = [
      "http://www.bog.gov.gh/rates",
      "https://bog.gov.gh.attacker.example/rates",
      "https://user:pass@www.bog.gov.gh/rates",
      "https://www.bog.gov.gh/",
      "https://www.bog.gov.gh/news/",
      "https://www.bog.gov.gh/wp-content/uploads/2026/11/files/AuctResults.pdf",
      "not a URL",
    ];
    for (const sourceUrl of invalidUrls) {
      expect(parseTbillRateInput({ ...validInput, sourceUrl }, now), sourceUrl).toMatchObject({ ok: false, error: expect.stringContaining("BoG T-Bill rate table or auction result") });
    }
  });

  it("canonicalizes trailing slash variants before persistence", () => {
    expect(parseTbillRateInput({
      ...validInput,
      sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates//",
    }, now)).toMatchObject({
      ok: true,
      value: { sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates" },
    });
    expect(parseTbillRateInput({
      ...validInput,
      sourceUrl: "https://www.bog.gov.gh/wp-content/uploads/2026/11/auctresults.pdf/",
    }, now)).toMatchObject({
      ok: true,
      value: { sourceUrl: "https://www.bog.gov.gh/wp-content/uploads/2026/11/auctresults.pdf" },
    });
  });
});
