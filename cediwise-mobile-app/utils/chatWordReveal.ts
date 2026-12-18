/**
 * Take up to `count` whole words (each with its trailing space) from `pending`.
 * A partial word waits for its space unless the stream is done, so words never split on screen.
 */
export function takeWords(
  pending: string,
  count: number,
  done: boolean,
): { reveal: string; rest: string } {
  let end = 0;
  for (let i = 0; i < count; i++) {
    const match = /^\s*\S+\s/.exec(pending.slice(end));
    if (!match) break;
    end += match[0].length;
  }
  if (end === 0 && done) end = pending.length;
  return { reveal: pending.slice(0, end), rest: pending.slice(end) };
}
