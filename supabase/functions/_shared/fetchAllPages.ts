/**
 * Read every row of a query; PostgREST caps a single response at max_rows.
 * Keyset paging: `page` returns the rows after `last`, so deletes between requests skip nothing.
 */
export async function fetchAllPages<T>(
  page: (last: T | undefined, limit: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = 500,
): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = [];
  for (;;) {
    const result = await page(data.at(-1), pageSize);
    if (result.error) return { data: [], error: result.error };
    data.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < pageSize) return { data, error: null };
  }
}
