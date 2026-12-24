import { fetchAllPages } from "./fetchAllPages.ts";

Deno.test("fetchAllPages reads past the first page", async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => i);
  const result = await fetchAllPages<number>((last) =>
    Promise.resolve({ data: rows.filter((n) => last === undefined || n > last).slice(0, 500), error: null })
  );
  if (result.error || result.data.length !== 1201 || result.data[1200] !== 1200) throw new Error("Rows were lost");
});

Deno.test("fetchAllPages skips nothing when rows are deleted between pages", async () => {
  let rows = Array.from({ length: 502 }, (_, i) => i);
  const result = await fetchAllPages<number>((last) => {
    const data = rows.filter((n) => last === undefined || n > last).slice(0, 500);
    rows = rows.filter((n) => n > 1);
    return Promise.resolve({ data, error: null });
  });
  if (!result.data.includes(500) || !result.data.includes(501)) throw new Error("Rows were skipped");
});

Deno.test("fetchAllPages stops on an error", async () => {
  const result = await fetchAllPages(() => Promise.resolve({ data: null, error: new Error("down") }));
  if (!result.error || result.data.length !== 0) throw new Error("Error was swallowed");
});
