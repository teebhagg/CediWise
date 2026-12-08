import { filterLocalExpenseExportRows } from "../expenseLocalExport";

const COMPLETE = { state: "complete" as const, windowStart: "2026-10-01", windowEnd: "2026-12-31", revision: "9" };
const row = (id: string, over: Partial<{ bucket: "needs" | "wants" | "savings"; categoryId: string | null; debtId: string | null; note: string; occurredAt: string }>) => ({
  id, userId: "u", cycleId: "c", bucket: "needs" as const, categoryId: "cat-food", debtId: null,
  amount: 1, note: "", occurredAt: "2026-12-04T10:00:00.000Z", source: "manual" as const, createdAt: "x", ...over,
});
const rows = [
  row("a", { note: "Melcom groceries" }),
  row("b", { bucket: "wants", categoryId: "cat-fun", note: "cinema" }),
  row("c", { occurredAt: "2026-11-30T23:30:00.000Z", note: "late november" }),
  row("d", { categoryId: null, note: "uncategorised" }),
];

describe("filterLocalExpenseExportRows", () => {
  it("applies bucket, month, category and note search like the server export", () => {
    const out = filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: "2026-12", timeZone: "UTC", categoryId: null }, COMPLETE);
    expect(out?.rows.map((r) => r.id)).toEqual(["a", "b", "d"]);
    expect(filterLocalExpenseExportRows(rows, { userId: "u", search: "cinema", bucket: "all", month: "2026-12", timeZone: "UTC", categoryId: null }, COMPLETE)?.rows.map((r) => r.id)).toEqual(["b"]);
    expect(filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "needs", month: "2026-12", timeZone: "UTC", categoryId: "cat-food" }, COMPLETE)?.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("uses the device time zone for month edges", () => {
    // 2026-11-30 23:30 UTC is 2026-12-01 in Accra's UTC+0? Accra is UTC+0, so use New York (UTC-5): still November.
    const out = filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: "2026-11", timeZone: "America/New_York", categoryId: null }, COMPLETE);
    expect(out?.rows.map((r) => r.id)).toEqual(["c"]);
  });

  it("exports every cached row as is for an all-time offline export, flagged as possibly incomplete", () => {
    const out = filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, COMPLETE);
    expect(out?.rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(out?.complete).toBe(false);
  });

  it("flags a month that starts before the confirmed window as possibly incomplete, but still exports it", () => {
    const early = { ...COMPLETE, windowStart: "2026-10-15T00:00:00.000Z" };
    const out = filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: "2026-10", timeZone: "UTC", categoryId: null }, early);
    expect(out?.rows.map((r) => r.id)).toEqual([]);
    expect(out?.complete).toBe(false);
    expect(filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: "2026-11", timeZone: "UTC", categoryId: null }, early)).toMatchObject({ complete: true });
  });

  it("exports cached rows even when local history is incomplete, flagged as possibly incomplete", () => {
    const out = filterLocalExpenseExportRows(rows, { userId: "u", search: "", bucket: "all", month: null, timeZone: "UTC", categoryId: null }, { ...COMPLETE, state: "partial" });
    expect(out?.rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(out?.complete).toBe(false);
  });
});
