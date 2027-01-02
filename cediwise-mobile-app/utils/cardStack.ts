/** Where the front card is now. It stays in front when others arrive; once it is gone, the one after it takes its place. */
export function frontPosition(ids: readonly string[], shown: { id: string | null; at: number }): number {
  const found = shown.id === null ? -1 : ids.indexOf(shown.id);
  return found >= 0 ? found : Math.min(shown.at, Math.max(ids.length - 1, 0));
}
