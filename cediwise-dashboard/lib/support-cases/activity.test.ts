import { describe, expect, it } from "vitest";
import { pageBoundary } from "./activity";

const time = (minute: number) => new Date(minute * 60_000).toISOString();

describe("support case paging", () => {
  it("reaches every item across lists of different lengths, in order", () => {
    const lists = [
      Array.from({ length: 1_050 }, (_, index) => time(2_000 - index)),
      Array.from({ length: 7 }, (_, index) => time(1_990 - index * 150)),
      [],
    ];
    const seen = new Set<string>();
    let before: string | null = null;
    let pages = 0;
    do {
      const loaded = lists.map((times) => times
        .filter((at) => before === null || Date.parse(at) <= Date.parse(before)).slice(0, 101));
      const page = pageBoundary(loaded, 100);
      const shown = loaded.flat().filter((at) => page.since === null || Date.parse(at) >= page.since);
      const previous = [...seen].map(Date.parse);
      // Nothing on a later page is newer than something already shown.
      if (previous.length) expect(Math.max(...shown.map(Date.parse))).toBeLessThanOrEqual(Math.min(...previous));
      shown.forEach((at) => seen.add(at));
      before = page.before;
      pages += 1;
    } while (before && pages < 50);
    expect(seen.size).toBe(new Set(lists.flat()).size);
    expect(pages).toBeLessThan(15);
  });

  it("needs no second page when everything fits", () => {
    expect(pageBoundary([[time(2), time(1)], []], 2)).toEqual({ since: null, before: null });
  });
});
