import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { useBudgetAggregateStore } from "../../stores/budgetAggregateStore";

const ROOT = join(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (name === "__tests__") return [];
    return statSync(join(ROOT, path)).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const callers = (pattern: RegExp) =>
  ["app", "components", "hooks"]
    .flatMap(sources)
    .filter((path) => pattern.test(readFileSync(join(ROOT, path), "utf8")))
    .map((path) => relative(".", path));

describe("budget cycle totals ownership", () => {
  it("is mounted once, at the app root", () => {
    expect(callers(/^\s*useBudgetAggregateSync\(/m)).toEqual(["app/_layout.tsx"]);
  });

  it("drops the previous account's totals when the account changes", () => {
    const store = useBudgetAggregateStore.getState();
    store.reset("a");
    store.setCycleAggregates({ c: { value: null, status: "stale", revision: null, checkedAt: null } });
    store.reset("b");
    expect(useBudgetAggregateStore.getState()).toMatchObject({ userId: "b", cycleAggregates: {} });
  });
});
