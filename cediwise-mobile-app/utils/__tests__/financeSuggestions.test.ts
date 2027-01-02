import {
  buildFinanceSuggestions,
  extraPaymentAmount,
  proposedLimit,
  type FinanceDebt,
  type FinanceSuggestionInput,
} from "@/utils/financeSuggestions";

const TODAY = "2026-12-17";
const cycle = { startDate: "2026-12-01", endDate: "2026-12-31" }; // 14 days left

function input(over: Partial<FinanceSuggestionInput> = {}): FinanceSuggestionInput {
  return { today: TODAY, cycle, categories: [], spentByCategoryId: {}, debts: [], ...over };
}

const cat = (id: string, limit: number, extra: object = {}) => ({ id, name: id.toUpperCase(), limitAmount: limit, isArchived: false, ...extra });

const debt = (over: Partial<FinanceDebt> = {}): FinanceDebt => ({
  id: "d1",
  name: "MTN loan",
  remainingAmount: 2000,
  monthlyPayment: 300,
  interestRate: 24,
  nextPaymentDate: null,
  scheduledPaymentAmount: null,
  isActive: true,
  ...over,
});

describe("proposedLimit", () => {
  it("rounds spend up to ₵10 and adds ₵10", () => {
    // spend 483 → 490 → +10 = 500; limit 400 + 10 = 410; the larger wins
    expect(proposedLimit(483, 400)).toBe(500);
  });

  it("never proposes less than the current limit plus ₵10", () => {
    expect(proposedLimit(100, 500)).toBe(510);
  });
});

describe("extraPaymentAmount", () => {
  it("takes 10% of the monthly payment, rounded down to ₵10", () => {
    expect(extraPaymentAmount(300, 2000)).toBe(30);
    expect(extraPaymentAmount(255, 2000)).toBe(20);
  });

  it("is at least ₵10", () => {
    expect(extraPaymentAmount(50, 2000)).toBe(10);
  });

  it("is capped at the remaining balance, and null below ₵10", () => {
    expect(extraPaymentAmount(300, 25)).toBe(25);
    expect(extraPaymentAmount(300, 5)).toBeNull();
  });
});

describe("limit rules", () => {
  it("suggests a higher limit for a category over its limit (priority 3)", () => {
    const [s] = buildFinanceSuggestions(input({ categories: [cat("transport", 200)], spentByCategoryId: { transport: 230 } }));
    expect(s).toMatchObject({ kind: "raise_limit", id: "limit:transport", over: true, priority: 3, newLimit: 240 });
  });

  it("warns near the limit (80%) with more than 3 days left (priority 2)", () => {
    const [s] = buildFinanceSuggestions(input({ categories: [cat("food", 500)], spentByCategoryId: { food: 400 } }));
    expect(s).toMatchObject({ kind: "raise_limit", over: false, priority: 2 });
  });

  it("does not warn below 80%", () => {
    expect(buildFinanceSuggestions(input({ categories: [cat("food", 500)], spentByCategoryId: { food: 399 } }))).toEqual([]);
  });

  it("does not warn in the last 3 days of the cycle, but still reports an overspend", () => {
    const late = { ...cycle, endDate: "2026-12-19" }; // 2 days left
    expect(buildFinanceSuggestions(input({ cycle: late, categories: [cat("food", 500)], spentByCategoryId: { food: 450 } }))).toEqual([]);
    expect(buildFinanceSuggestions(input({ cycle: late, categories: [cat("food", 500)], spentByCategoryId: { food: 600 } }))).toHaveLength(1);
  });

  it("does not treat saving more than planned for the rent advance as overspending", () => {
    const rent = cat("rent", 900, { name: "Rent advance" });
    expect(buildFinanceSuggestions(input({ categories: [rent], spentByCategoryId: { rent: 1000 } }))).toEqual([]);
  });

  it("ignores archived categories and categories without a limit", () => {
    const rows = buildFinanceSuggestions(
      input({
        categories: [cat("a", 100, { isArchived: true }), cat("b", 0)],
        spentByCategoryId: { a: 500, b: 500 },
      }),
    );
    expect(rows).toEqual([]);
  });
});

describe("debt rules", () => {
  it("asks for the scheduled payment when it is due within 3 days (priority 3)", () => {
    const [s] = buildFinanceSuggestions(input({ debts: [debt({ nextPaymentDate: "2026-12-20", scheduledPaymentAmount: 320 })] }));
    expect(s).toMatchObject({ kind: "record_payment", reason: "due", amount: 320, priority: 3 });
  });

  it("uses the monthly payment when no scheduled amount is set", () => {
    const [s] = buildFinanceSuggestions(input({ debts: [debt({ nextPaymentDate: "2026-12-17" })] }));
    expect(s).toMatchObject({ reason: "due", amount: 300 });
  });

  it("does not ask for a payment due after 3 days or already past", () => {
    const rows = buildFinanceSuggestions(input({ debts: [debt({ nextPaymentDate: "2026-12-21", interestRate: 0 })] }));
    expect(rows).toEqual([]);
    expect(buildFinanceSuggestions(input({ debts: [debt({ nextPaymentDate: "2026-12-10", interestRate: 0 })] }))).toEqual([]);
  });

  it("suggests an extra payment on the highest-interest debt (priority 1)", () => {
    const rows = buildFinanceSuggestions(
      input({
        debts: [debt({ id: "low", name: "Shop credit", interestRate: 5 }), debt({ id: "high", name: "MTN loan", interestRate: 24 })],
      }),
    );
    expect(rows).toEqual([expect.objectContaining({ id: "extra:high", kind: "record_payment", amount: 30, priority: 1 })]);
  });

  it("does not suggest an extra payment on a debt that is already due", () => {
    const rows = buildFinanceSuggestions(input({ debts: [debt({ nextPaymentDate: "2026-12-18" })] }));
    expect(rows.map((r) => r.id)).toEqual(["payment-due:d1"]);
  });

  it("ignores inactive debts", () => {
    expect(buildFinanceSuggestions(input({ debts: [debt({ isActive: false })] }))).toEqual([]);
  });
});

describe("ranking", () => {
  it("puts due payments and overspends above warnings and extra payments", () => {
    const rows = buildFinanceSuggestions(
      input({
        categories: [cat("food", 500), cat("transport", 200)],
        spentByCategoryId: { food: 420, transport: 260 },
        debts: [debt({ nextPaymentDate: "2026-12-18" })],
      }),
    );
    expect(rows.map((r) => r.priority)).toEqual([3, 3, 2]);
  });
});
