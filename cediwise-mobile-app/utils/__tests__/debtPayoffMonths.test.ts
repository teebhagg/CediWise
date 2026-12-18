/**
 * The per-debt payoff date and the longest-estimate horizon must agree. The date
 * divided floats (0.07 / 0.01 = 7.000000000000001, ceil 8) while the horizon used
 * integer pesewas (7). Both must use the same exact integer count.
 */
import { calculateLongestPrincipalOnlyPayoffMonths, calculatePrincipalOnlyPayoffDate } from "@/utils/debtPayoff";

const asOf = new Date(2026, 0, 15); // 15 Jan 2026

function monthsBetween(date: string | null): number | null {
  if (!date) return null;
  const [y, m] = date.split("-").map(Number);
  return (y - 2026) * 12 + (m - 1);
}

describe("principal-only payoff months", () => {
  it("counts an exact float-division case as 7 months, not 8", () => {
    const debt = { remainingAmount: 0.07, monthlyPayment: 0.01 };
    expect(monthsBetween(calculatePrincipalOnlyPayoffDate(debt, asOf))).toBe(7);
    expect(calculateLongestPrincipalOnlyPayoffMonths([debt])).toBe(7);
  });

  it("agrees with the longest-estimate horizon for decimal amounts", () => {
    const debt = { remainingAmount: 4.2, monthlyPayment: 0.7 };
    expect(monthsBetween(calculatePrincipalOnlyPayoffDate(debt, asOf))).toBe(6);
    expect(calculateLongestPrincipalOnlyPayoffMonths([debt])).toBe(6);
  });

  it("returns null when an amount is not representable in pesewas", () => {
    expect(calculatePrincipalOnlyPayoffDate({ remainingAmount: 1.001, monthlyPayment: 0.1 }, asOf)).toBeNull();
  });
});
