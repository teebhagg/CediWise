/**
 * Lines up lists that were each cut off at `limit` rows, newest first, so a page covers
 * one complete stretch of time. Each list must have been asked for `limit + 1` rows.
 *
 * `since` is the oldest time the page can show without gaps, and `before` is where the
 * next page starts. Both are null when everything fits. `before` is rounded up by a
 * millisecond because the database keeps finer times than JavaScript, so an item on the
 * boundary can appear on both pages but never on neither.
 */
export function pageBoundary(lists: string[][], limit: number): { since: number | null; before: string | null } {
  const cutOff = lists.filter((times) => times.length > limit).map((times) => Date.parse(times[limit - 1]));
  if (cutOff.length === 0) return { since: null, before: null };
  const since = Math.max(...cutOff);
  return { since, before: new Date(since + 1).toISOString() };
}
