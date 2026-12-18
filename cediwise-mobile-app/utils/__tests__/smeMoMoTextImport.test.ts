import { parseSMEAmountText, parseSMEMoMoText } from "../smeMoMoTextImport";

describe("parseSMEMoMoText", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");

  it("creates explicit, reviewable expense drafts without saving income or transfers", () => {
    const drafts = parseSMEMoMoText([
      "Payment made for GHS 125.50 to Market Shop. Current Balance: GHS 500.00",
      "Payment received for GHS 900.00 from Customer One.",
      "Cash Out of GHS 50.00",
      "unrecognized text",
    ].join("\n"), { now, expenseCategory: "Supplies" });

    expect(drafts).toEqual([{
      type: "expense",
      amount: 125.5,
      description: "MoMo → Market Shop",
      category: "Supplies",
      transactionDate: "2026-12-01",
      paymentMethod: "momo",
      vatApplicable: false,
      vatAmount: 0,
      notes: "Imported from pasted MoMo message. Review date and details.",
    }]);
  });

  it("returns no drafts for empty or unsupported text", () => {
    expect(parseSMEMoMoText("" , { now })).toEqual([]);
    expect(parseSMEMoMoText("Payment for GHS 4.000 to merchant", { now })).toEqual([]);
  });

  it("parses a local CSV statement only when direction is explicit and keeps rows editable", () => {
    const drafts = parseSMEMoMoText([
      "Transaction Date,Description,Debit (GHS),Credit (GHS)",
      "2026-11-30,\"Market, Shop\",125.50,",
      "30/11/2026,Customer payment,,900.00",
      "2026-11-30,Ambiguous transfer,50.00,20.00",
      "not-a-date,Unsupported row,25.00,",
    ].join("\n"), { now, expenseCategory: "Supplies", incomeCategory: "Sales" });

    expect(drafts).toEqual([
      expect.objectContaining({ type: "expense", amount: 125.5, description: "Market, Shop", category: "Supplies", transactionDate: "2026-11-30", vatApplicable: false }),
      expect.objectContaining({ type: "income", amount: 900, description: "Customer payment", category: "Sales", transactionDate: "2026-11-30", vatApplicable: false }),
    ]);
  });

  it("requires a supported header row for a CSV statement", () => {
    expect(parseSMEMoMoText("Date,Description,Amount\n2026-11-30,Sale,50.00", { now })).toEqual([]);
  });

  it("rejects malformed grouping, negative amounts and rows with an invalid sibling amount", () => {
    const drafts = parseSMEMoMoText([
      "Date,Description,Debit,Credit",
      "2026-11-30,Malformed credit,20.00,1,23",
      "2026-11-30,Valid debit,20.00,",
      "2026-11-30,Extra cells,20.00,,unexpected",
    ].join("\n"), { now });

    expect(drafts.map(({ description }) => description)).toEqual(["Valid debit"]);
    expect(parseSMEMoMoText([
      "Date,Description,Amount,Type",
      "2026-11-30,Negative incoming,-20,Credit",
      "2026-11-30,Malformed amount,1,23,Expense",
    ].join("\n"), { now })).toEqual([]);
    expect(parseSMEMoMoText([
      "Date,Description,Amount,Type,Debit,Credit",
      "2026-11-30,Contradiction,25.00,Credit,25.00,",
      "2026-11-30,Zero mismatch,0,Expense,25.00,",
    ].join("\n"), { now })).toEqual([]);
  });

  it("fails closed on malformed statement CSV instead of parsing rows as SMS alerts", () => {
    const malformed = [
      "Date,Description,Amount,Type",
      '2026-11-30,"Payment made for GHS 25.00 to Market Shop. Current Balance: GHS 500.00,50,Expense',
    ].join("\n");
    expect(parseSMEMoMoText(malformed, { now })).toEqual([]);
    expect(parseSMEMoMoText(`\n  ${malformed}`, { now })).toEqual([]);
  });

  it("accepts only well-formed, safely representable currency values", () => {
    expect(parseSMEAmountText("GHS 1,234.50")).toBe(1234.5);
    expect(parseSMEAmountText("10.999")).toBeNull();
    expect(parseSMEAmountText("1GHS2")).toBeNull();
    expect(parseSMEAmountText('12"34"')).toBeNull();
    expect(parseSMEAmountText("9007199254740992.99")).toBeNull();
    expect(parseSMEAmountText("70368744177664.09")).toBeNull();
    expect(parseSMEAmountText("35184372088832.00")).toBe(35_184_372_088_832);
    expect(parseSMEAmountText("35184372088832.01")).toBeNull();
    expect(parseSMEAmountText("-20.00")).toBe(-20);
  });

  it("parses currency amounts on runtimes without Intl formatToParts", () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, "formatToParts");
    Object.defineProperty(Intl.NumberFormat.prototype, "formatToParts", { configurable: true, value: undefined });
    try {
      expect(parseSMEAmountText("GHS 380.00")).toBe(380);
    } finally {
      if (descriptor) Object.defineProperty(Intl.NumberFormat.prototype, "formatToParts", descriptor);
    }
  });
});
