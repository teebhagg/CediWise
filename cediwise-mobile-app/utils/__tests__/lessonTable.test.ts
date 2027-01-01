import bundled from "@/content/bundledLessons.json";
import { isNumericColumn, tableColumnWidths } from "../lessonTable";

const total = (widths: number[]) => widths.reduce((sum, width) => sum + width, 0);

describe("lesson table columns", () => {
  it("fills the screen when the text is short", () => {
    const widths = tableColumnWidths(["Category", "Share"], [["Needs", "50%"], ["Wants", "30%"]], 360);
    expect(total(widths)).toBeCloseTo(360);
  });

  it("wraps long text to fit instead of running off the screen", () => {
    const widths = tableColumnWidths(
      ["Check", "Why"],
      [["Ask who they are registered with", "A registered operator can be traced"], ["Agree the fee first", "Many collectors keep one day of your contribution each month"]],
      360,
    );
    expect(total(widths)).toBeCloseTo(360);
    expect(Math.min(...widths)).toBeGreaterThan(100);
  });

  it("scrolls only when the columns cannot fit", () => {
    const text = "Several words of explanation";
    expect(total(tableColumnWidths(["A", "B", "C", "D", "E"], [[text, text, text, text, text]], 360))).toBeGreaterThan(360);
  });

  it("gives larger text more room", () => {
    const rows = [["Commission", "Contribution", "Registration"]];
    expect(total(tableColumnWidths(["A", "B", "C"], rows, 200, 2))).toBeGreaterThan(total(tableColumnWidths(["A", "B", "C"], rows, 200, 1)));
  });

  it("fits every two- and three-column table we ship on a small phone without splitting words", () => {
    const text = JSON.stringify(bundled);
    expect(text).toContain('"table"');
    const tables: { headers: string[]; rows: string[][] }[] = [];
    const walk = (node: unknown) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node !== "object" || !node) return;
      const section = node as { type?: string; headers: string[]; rows: string[][] };
      if (section.type === "table") tables.push(section);
      Object.values(node).forEach(walk);
    };
    walk(bundled);
    const wide = tables.filter((table) => table.headers.length <= 3 && total(tableColumnWidths(table.headers, table.rows, 335)) > 336);
    expect(tables.length).toBeGreaterThan(40);
    expect(wide.map((table) => [table.headers.join("|"), Math.round(total(tableColumnWidths(table.headers, table.rows, 335)))])).toEqual([]);
  });
});

describe("numeric columns", () => {
  it("recognises amounts and percentages", () => {
    expect(isNumericColumn(["50%", "30%", "20%"])).toBe(true);
    expect(isNumericColumn(["GHS 1,200", "GH¢600", "—"])).toBe(true);
  });
  it("leaves words and mixed cells on the left", () => {
    expect(isNumericColumn(["Rent, food", "50%"])).toBe(false);
    expect(isNumericColumn(["2 months", "3 months"])).toBe(false);
    expect(isNumericColumn(["—", ""])).toBe(false);
  });
});
