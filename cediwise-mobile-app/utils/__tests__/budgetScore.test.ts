import { computeBudgetScore } from "../budgetScore";

const day = (d: number) => `2026-12-${String(d).padStart(2, "0")}T12:00:00Z`;
const spend = (amount: number, d: number, bucket: "needs" | "wants" | "savings" = "needs") => ({ bucket, amount, occurredAt: day(d) });
const score = (transactions: ReturnType<typeof spend>[], today = 16) =>
  computeBudgetScore({
    needsLimit: 2000, wantsLimit: 1000, savingsLimit: 1000, transactions,
    cycleStartDate: "2026-12-01", cycleEndDate: "2026-12-31", now: Date.parse(day(today)),
  });
const value = (transactions: ReturnType<typeof spend>[]) => score(transactions)!.score;

describe("computeBudgetScore", () => {
  it("shows nothing for no data or under two weeks of spending", () => {
    expect(score([])).toBeNull();
    expect(score([spend(3000, 1)], 2)).toBeNull();
  });
  it("is 100 when the money should last, even after a large rent payment", () => {
    expect(score([spend(1200, 1), spend(100, 4), spend(100, 8)])).toEqual({ score: 100, summary: "Your money should last until payday." });
  });
  it("warns before a limit is passed when the pace runs out early", () => {
    const result = score([spend(700, 1), spend(650, 4), spend(650, 8)])!;
    expect(result.score).toBeLessThan(100);
    expect(result.summary).toContain("short before payday");
  });
  it("gets strictly worse as overspending grows, in either bucket", () => {
    const rent = spend(2000, 1);
    const results = [1, 600, 3000, 6000].map((extra) => value([rent, spend(extra, 2)]));
    expect(results).toEqual([...results].sort((a, b) => b - a));
    expect(new Set(results).size).toBe(results.length);
    expect(value([rent, spend(600, 2), spend(1500, 3, "wants")])).toBeLessThan(value([rent, spend(600, 2)]));
  });
  it("never lowers the score for saving", () => {
    const spent = [spend(2600, 1)];
    expect(value([...spent, spend(5000, 2, "savings")])).toBe(value(spent));
    expect(score([spend(100, 1), spend(1000, 2, "savings")])!.summary).toBe("Savings target reached and spending is on pace.");
  });
  it("names the bucket that is over", () => {
    expect(score([spend(100, 1), spend(1200, 2, "wants")])!.summary).toBe("Wants spending is ₵200.00 over its limit.");
  });
});
