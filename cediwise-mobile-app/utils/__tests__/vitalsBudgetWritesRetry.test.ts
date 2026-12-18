import { readFileSync } from "node:fs";
import path from "node:path";

// Every budget write in the personalization save must be wrapped so a stale
// persisted revision re-reads and retries instead of failing the whole setup.
const source = readFileSync(path.join(__dirname, "../../app/vitals/index.tsx"), "utf8");
const WRITES = [
  "updateIncomeSource",
  "addIncomeSource",
  "updateCycleDay",
  "updateCycleAllocation",
  "updateCategoryLimit",
  "addCategory",
  "setupBudget",
  "recalculateBudget",
];

describe("vitals budget writes retry on revision change", () => {
  it.each(WRITES)("wraps budget.%s in retryBudgetWrite", (name) => {
    const calls = [...source.matchAll(new RegExp(`budget\\.${name}\\(`, "g"))];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const before = source.slice(0, call.index).slice(-80);
      expect(before).toMatch(/retryBudgetWrite\(\(\) => $/);
    }
  });
});
