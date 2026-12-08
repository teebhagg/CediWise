/* eslint-disable import/first */
const mockWriteAsStringAsync = jest.fn();
const mockShareAsync = jest.fn();

jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache",
  writeAsStringAsync: (...args: unknown[]) => mockWriteAsStringAsync(...args),
}));

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: (...args: unknown[]) => mockShareAsync(...args),
}));

jest.mock("@/types/sme", () => ({
  PAYMENT_METHOD_LABELS: { cash: "Cash", momo: "Mobile Money", bank: "Bank Transfer", card: "Card", cheque: "Cheque", other: "Other" },
}));

import { exportSMETransactionsCSV } from "../smeExport";

const transactions = [
  {
    id: "sale-1",
    userId: "user-1",
    type: "income" as const,
    amount: 100,
    description: "Sale",
    category: "Sales",
    transactionDate: "2026-05-05",
    paymentMethod: "cash" as const,
    vatApplicable: true,
    vatAmount: 16.67,
    notes: null,
    createdAt: "2026-05-05T12:00:00.000Z",
    updatedAt: "2026-05-05T12:00:00.000Z",
  },
  {
    id: "expense-1",
    userId: "user-1",
    type: "expense" as const,
    amount: 22.5,
    description: "Bus fare",
    category: "Transport",
    transactionDate: "2026-05-10",
    paymentMethod: "cash" as const,
    vatApplicable: false,
    vatAmount: 0,
    notes: null,
    createdAt: "2026-05-10T12:00:00.000Z",
    updatedAt: "2026-05-10T12:00:00.000Z",
  },
];

describe("SME CSV export", () => {
  beforeEach(() => {
    mockWriteAsStringAsync.mockReset().mockResolvedValue(undefined);
    mockShareAsync.mockReset().mockResolvedValue(undefined);
  });

  it("includes the filtered date span, currency, row counts, and reconciled totals", async () => {
    await exportSMETransactionsCSV(
      transactions,
      "Corner Shop",
      ["Transaction type: All", "Date range: Custom"],
      3,
    );

    const [, csv] = mockWriteAsStringAsync.mock.calls[0];
    expect(csv).toContain("Export period: 2026-05-05 to 2026-05-10");
    expect(csv).toContain("Currency: GHS");
    expect(csv).toContain("Transactions included: 2");
    expect(csv).toContain("Transactions excluded by filters: 1");
    expect(csv).toContain("Income total (GHS): 100.00");
    expect(csv).toContain("Expense total (GHS): 22.50");
    expect(csv).toContain("Net total (GHS): 77.50");
    expect(csv).toContain("Transaction type: All");
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
  });

  it("labels an empty export and reports every ledger row as excluded", async () => {
    await exportSMETransactionsCSV([], "Corner Shop", ["Transaction type: Income"], 2);

    const [, csv] = mockWriteAsStringAsync.mock.calls[0];
    expect(csv).toContain("Export period: No transactions");
    expect(csv).toContain("Transactions included: 0");
    expect(csv).toContain("Transactions excluded by filters: 2");
    expect(csv).toContain("Income total (GHS): 0.00");
    expect(csv).toContain("Expense total (GHS): 0.00");
    expect(csv).toContain("Net total (GHS): 0.00");
  });

  it("reconciles summary totals to rounded CSV row amounts", async () => {
    const fractional = [{ ...transactions[0], amount: 10.075 }];
    await exportSMETransactionsCSV(fractional, "Corner Shop", [], 1);

    const [, csv] = mockWriteAsStringAsync.mock.calls[0];
    expect(csv).toContain("Income total (GHS): 10.08");
    expect(csv).toContain("2026-05-05,Income,Sale,Sales,10.08,Yes");
  });

  it("excludes malformed financial rows and reports their count", async () => {
    const invalid = [{ ...transactions[0], amount: Number.NaN }];
    await exportSMETransactionsCSV(invalid, "Corner Shop", [], 1);

    const [, csv] = mockWriteAsStringAsync.mock.calls[0];
    expect(csv).toContain("Transactions included: 0");
    expect(csv).toContain("Transactions excluded by filters: 0");
    expect(csv).toContain("Transactions excluded as invalid: 1");
    expect(csv).toContain("Income total (GHS): 0.00");
    expect(csv).toContain("Transactions excluded by filters: 0");
    expect(csv).not.toContain("NaN");
  });

  it("preserves negative VAT values and sums large totals exactly", async () => {
    const largeRows = [
      { ...transactions[0], id: "large-a", amount: 8_000_000_000_000, vatAmount: -2.5 },
      { ...transactions[0], id: "large-b", amount: 8_000_000_000_000, vatAmount: 0 },
    ];
    await exportSMETransactionsCSV(largeRows, "Corner Shop", [], 2);

    const [, csv] = mockWriteAsStringAsync.mock.calls[0];
    expect(csv).toContain("Income total (GHS): 16000000000000.00");
    expect(csv).toContain(",8000000000000.00,Yes,-2.50,Cash,");
  });
});
