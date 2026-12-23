/** Read every row of a query; PostgREST caps a single response at max_rows. */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  pageSize = 500,
): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = [];
  for (let from = 0;; from += pageSize) {
    const result = await page(from, from + pageSize - 1);
    if (result.error) return { data: [], error: result.error };
    data.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < pageSize) return { data, error: null };
  }
}
