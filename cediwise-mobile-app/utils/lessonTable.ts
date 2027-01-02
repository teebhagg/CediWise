const CHAR_WIDTH = 7.6;
const MIN_COLUMN = 56;
/** A column of sentences needs about this much before it wraps into a tall, thin stack. */
const COMFORTABLE_COLUMN = 92;
const MAX_COLUMN = 260;
/** With more columns than this, scrolling reads better than squeezing. */
const MAX_FITTED_COLUMNS = 3;
/** Space between one column's text and the next. */
export const COLUMN_GAP = 14;

const longestWord = (text: string) => Math.max(0, ...text.split(/\s+|(?<=[/-])/).map((word) => word.length));

/** True when every filled cell is an amount or a percentage, so the column reads best lined up on the right. */
export function isNumericColumn(cells: readonly string[]): boolean {
  const filled = cells.map((cell) => cell.replace(/GHS|GH¢|GH₵|₵/g, "").trim()).filter((cell) => cell && !/^[-–—]$/.test(cell));
  return filled.length > 0 && filled.every((cell) => /^[~≈<>+\-−]?[\d.,\s]+%?$/.test(cell));
}

/**
 * One width per column, shared by the header and every row so they line up.
 * Fits the screen by wrapping text; only a table that cannot fit is wider and scrolls.
 */
export function tableColumnWidths(headers: readonly string[], rows: readonly (readonly string[])[], available: number, fontScale = 1): number[] {
  const char = CHAR_WIDTH * fontScale;
  const columns = headers.map((header, index) => {
    const cells = [header, ...rows.map((row) => row[index] ?? "")];
    const gap = index < headers.length - 1 ? COLUMN_GAP : 0;
    const ideal = Math.min(MAX_COLUMN * fontScale, Math.max(MIN_COLUMN, ...cells.map((cell) => cell.length * char)));
    const word = Math.max(MIN_COLUMN, ...cells.map((cell) => longestWord(cell) * char));
    return { ideal: Math.max(ideal, word) + gap, comfortable: Math.max(word, Math.min(ideal, COMFORTABLE_COLUMN * fontScale)) + gap, word: word + gap };
  });
  type Size = keyof (typeof columns)[number];
  const sum = (size: Size) => columns.reduce((total, column) => total + column[size], 0);
  /** Every column gets `from`, then the space left is shared by how much more each one wants. */
  const between = (from: Size, to: Size) =>
    columns.map((column) => column[from] + (available - sum(from)) * ((column[to] - column[from]) / (sum(to) - sum(from))));

  const ideal = sum("ideal");
  if (ideal <= available) return columns.map((column) => column.ideal * (available / ideal));
  if (sum("comfortable") <= available) return between("comfortable", "ideal");
  if (columns.length <= MAX_FITTED_COLUMNS && sum("word") <= available) return between("word", "comfortable");
  return columns.map((column) => column.comfortable);
}
