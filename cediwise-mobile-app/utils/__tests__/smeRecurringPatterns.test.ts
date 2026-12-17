import { addDays, detectRecurringPatterns, normaliseDescription, selectPattern, type RecurringPattern } from "@/utils/smeRecurringPatterns";
import type { SMETransaction } from "@/types/sme";

const TODAY = "2026-12-17";

function tx(over: Partial<SMETransaction>): SMETransaction {
  return {
    id: over.id ?? Math.random().toString(36).slice(2),
    userId: "u1",
    type: "expense",
    amount: 240,
    description: "Coke crates",
    category: "Stock",
    transactionDate: "2026-12-10",
    paymentMethod: "momo",
    vatApplicable: false,
    vatAmount: 0,
    notes: null,
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

/** Weekly entries ending on `last`. */
function weekly(last: string, count: number, base: Partial<SMETransaction> = {}): SMETransaction[] {
  return Array.from({ length: count }, (_, i) =>
    tx({ ...base, id: `${base.description ?? "c"}-${i}`, transactionDate: addDays(last, -7 * i) as string }),
  );
}

describe("normaliseDescription", () => {
  it.each([
    ["  Coke   Crates ", "coke crates"],
    ["STOCK", "stock"],
    ["a\tb", "a b"],
  ])("normalises %j to %j", (input, expected) => {
    expect(normaliseDescription(input)).toBe(expected);
  });
});

describe("detectRecurringPatterns", () => {
  it("finds a weekly expense with 3 or more entries", () => {
    const patterns = detectRecurringPatterns(weekly("2026-12-10", 4), TODAY);
    expect(patterns).toHaveLength(1);
    expect(patterns[0]).toMatchObject({
      key: "expense:coke crates",
      type: "expense",
      description: "Coke crates",
      count: 4,
      medianAmount: 240,
      lastDate: "2026-12-10",
      lastPaymentMethod: "momo",
    });
  });

  it("does not suggest a pattern with only 2 entries", () => {
    expect(detectRecurringPatterns(weekly("2026-12-10", 2), TODAY)).toEqual([]);
  });

  it("ignores entries older than 60 days, but keeps the rest", () => {
    const old = weekly("2026-10-01", 3); // all more than 60 days before today
    const recent = weekly("2026-12-10", 2);
    expect(detectRecurringPatterns([...old, ...recent], TODAY)).toEqual([]);
  });

  it("ignores entries dated after today", () => {
    const future = weekly("2026-12-31", 3);
    expect(detectRecurringPatterns(future, TODAY)).toEqual([]);
  });

  it("rejects amounts that vary more than 20% from the median", () => {
    const rows = [
      tx({ id: "a", amount: 240, transactionDate: "2026-12-10" }),
      tx({ id: "b", amount: 240, transactionDate: "2026-12-03" }),
      tx({ id: "c", amount: 400, transactionDate: "2025-11-26" }),
    ];
    expect(detectRecurringPatterns(rows, TODAY)).toEqual([]);
  });

  it("accepts amounts within 20% of the median", () => {
    const rows = [
      tx({ id: "a", amount: 240, transactionDate: "2026-12-10" }),
      tx({ id: "b", amount: 270, transactionDate: "2026-12-03" }),
      tx({ id: "c", amount: 215, transactionDate: "2026-11-26" }),
    ];
    expect(detectRecurringPatterns(rows, TODAY)).toHaveLength(1);
  });

  it("rejects irregular gaps", () => {
    const rows = ["2026-12-10", "2026-12-01", "2026-11-20"].map((d, i) =>
      tx({ id: `x${i}`, transactionDate: d }),
    );
    // gaps of 9 and 11 days: median 10, neither weekly nor monthly
    expect(detectRecurringPatterns(rows, TODAY)).toEqual([]);
  });

  it("accepts a monthly pattern", () => {
    const rows = ["2026-12-05", "2026-11-05", "2026-10-06"].map((d, i) =>
      tx({ id: `m${i}`, description: "Shop rent", category: "Rent", amount: 450, transactionDate: d }),
    );
    expect(detectRecurringPatterns(rows, TODAY)[0]).toMatchObject({ description: "Shop rent", count: 3 });
  });

  it("groups descriptions regardless of case and spacing", () => {
    const rows = [
      tx({ id: "a", description: "Coke crates", transactionDate: "2026-12-10" }),
      tx({ id: "b", description: " coke  CRATES ", transactionDate: "2026-12-03" }),
      tx({ id: "c", description: "COKE crates", transactionDate: "2026-11-26" }),
    ];
    expect(detectRecurringPatterns(rows, TODAY)[0].count).toBe(3);
  });

  it("keeps income and expense with the same description apart", () => {
    const rows = [
      ...weekly("2026-12-10", 3, { description: "Water", type: "expense" }),
      ...weekly("2026-12-10", 2, { description: "Water", type: "income" }),
    ];
    const patterns = detectRecurringPatterns(rows, TODAY);
    expect(patterns.map((p) => p.key)).toEqual(["expense:water"]);
  });

  it("ignores rows with an invalid amount or date", () => {
    const rows = [
      ...weekly("2026-12-10", 2),
      tx({ id: "bad-amount", amount: Number.NaN, transactionDate: "2026-12-03" }),
      tx({ id: "bad-date", transactionDate: "not-a-date" }),
    ];
    expect(detectRecurringPatterns(rows, TODAY)).toEqual([]);
  });

  it("ranks by count, then most recent", () => {
    const rows = [
      ...weekly("2026-12-10", 3, { description: "Fuel" }),
      ...weekly("2026-12-12", 4, { description: "Gas" }),
    ];
    expect(detectRecurringPatterns(rows, "2026-12-17").map((p) => p.description)).toEqual(["Gas", "Fuel"]);
  });

  it("skips a dismissed pattern until its last hidden day has passed", () => {
    const rows = weekly("2026-12-10", 4);
    expect(detectRecurringPatterns(rows, TODAY, { "expense:coke crates": "2027-01-16" })).toEqual([]);
    expect(detectRecurringPatterns(rows, TODAY, { "expense:coke crates": "2026-12-16" })).toHaveLength(1);
  });

  it("returns nothing for an invalid today", () => {
    expect(detectRecurringPatterns(weekly("2026-12-10", 4), "bad")).toEqual([]);
  });
});

describe("selectPattern", () => {
  const expense = { key: "expense:coke crates", type: "expense", description: "Coke crates" } as RecurringPattern;
  const sale = { key: "income:shop sales", type: "income", description: "Shop sales" } as RecurringPattern;
  const all = [expense, sale];

  it("returns the first pattern when no filter is set", () => {
    expect(selectPattern(all)).toBe(expense);
  });

  it("only offers the kind of entry the screen is showing", () => {
    expect(selectPattern(all, { type: "income" })).toBe(sale);
    expect(selectPattern([expense], { type: "income" })).toBeNull();
  });

  it("hides the pattern the user is already entering, ignoring case and spacing", () => {
    expect(selectPattern([expense], { excludeDescription: "  coke  CRATES " })).toBeNull();
    expect(selectPattern(all, { excludeDescription: "Coke crates" })).toBe(sale);
  });
});

describe("addDays", () => {
  it("adds days across a month boundary", () => {
    expect(addDays("2026-12-17", 30)).toBe("2027-01-16");
  });

  it("returns null for an invalid date", () => {
    expect(addDays("17/12/2026", 1)).toBeNull();
  });
});
