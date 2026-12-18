import { buildCursorFilter, fetchAllCursorPages } from "../cursorPagination";

type Row = { id: string; date: string };

const row = (index: number): Row => ({
  id: String(index),
  date: `2026-01-${String(Math.floor(index / 2) + 1).padStart(2, "0")}`,
});

describe("fetchAllCursorPages", () => {
  it("loads every page while retaining duplicate-date rows at page boundaries", async () => {
    const source = Array.from({ length: 1_051 }, (_, index) => row(index));
    const cursors: (string | undefined)[] = [];

    const result = await fetchAllCursorPages<Row>({
      pageSize: 500,
      fetchPage: async (cursor, pageSize) => {
        cursors.push(cursor?.id);
        const start = cursor ? Number(cursor.id) + 1 : 0;
        return { data: source.slice(start, start + pageSize), error: null };
      },
      getCursor: (item) => ({ value: item.date, id: item.id }),
    });

    expect(result).toHaveLength(1_051);
    expect(result.map((item) => item.id)).toEqual(source.map((item) => item.id));
    expect(cursors).toEqual([undefined, "499", "999"]);
  });

  it("stops on an empty page and propagates query errors", async () => {
    const error = new Error("query failed");
    await expect(
      fetchAllCursorPages<Row>({
        pageSize: 2,
        fetchPage: async () => ({ data: null, error }),
        getCursor: (item) => ({ value: item.date, id: item.id }),
      })
    ).rejects.toBe(error);
  });

  it("fails closed if a full page returns the same cursor", async () => {
    await expect(
      fetchAllCursorPages<Row>({
        pageSize: 1,
        fetchPage: async () => ({ data: [{ id: "same", date: "2026-01-01" }], error: null }),
        getCursor: (item) => ({ value: item.date, id: item.id }),
      })
    ).rejects.toThrow("Cursor pagination did not advance");
  });
});

describe("buildCursorFilter", () => {
  it("builds date plus UUID tie-breaker filters for both history tables", () => {
    const id = "e2e519e5-dffc-41b7-87a0-4cb813c50634";
    expect(buildCursorFilter("occurred_at", {
      value: "2026-11-20T10:15:30.123+00:00",
      id,
    })).toBe(`occurred_at.lt.2026-11-20T10:15:30.123+00:00,and(occurred_at.eq.2026-11-20T10:15:30.123+00:00,id.gt.${id})`);
    expect(buildCursorFilter("transaction_date", {
      value: "2026-11-20",
      id,
    })).toBe(`transaction_date.lt.2026-11-20,and(transaction_date.eq.2026-11-20,id.gt.${id})`);
  });

  it("rejects a malformed date or non-UUID cursor", () => {
    expect(() => buildCursorFilter("transaction_date", {
      value: "2026-11-20),or(id.gt.0",
      id: "e2e519e5-dffc-41b7-87a0-4cb813c50634",
    })).toThrow("Invalid server cursor");
    expect(() => buildCursorFilter("occurred_at", {
      value: "2026-11-20T10:15:30Z",
      id: "not-an-id",
    })).toThrow("Invalid server cursor");
  });
});
