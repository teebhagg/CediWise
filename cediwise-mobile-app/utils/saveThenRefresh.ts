/** Persist first; a later summary refresh must not make a successful save look failed. */
export async function saveThenRefresh<T>(
  save: () => Promise<T>,
  refresh: () => Promise<unknown>,
): Promise<
  | { result: T; refreshed: true }
  | { result: T; refreshed: false; refreshError: unknown }
> {
  const result = await save();
  try {
    await refresh();
    return { result, refreshed: true };
  } catch (refreshError) {
    return { result, refreshed: false, refreshError };
  }
}
