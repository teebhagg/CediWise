import { fetchAllPages } from "./fetchAllPages.ts";

Deno.test("fetchAllPages reads past the first page", async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => i);
  const result = await fetchAllPages((from, to) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }));
  if (result.error || result.data.length !== 1201 || result.data[1200] !== 1200) throw new Error("Rows were lost");
});

Deno.test("fetchAllPages stops on an error", async () => {
  const result = await fetchAllPages(() => Promise.resolve({ data: null, error: new Error("down") }));
  if (!result.error || result.data.length !== 0) throw new Error("Error was swallowed");
});
