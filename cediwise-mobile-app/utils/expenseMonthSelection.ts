/** Return a local-calendar date key without converting through UTC. */
export function getExpenseMonthDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Keep a selected day when it belongs to the displayed month. */
export function getExpenseMonthPickerDateKey(
  monthKey: string,
  selectedDateKey?: string | null,
): string {
  return selectedDateKey?.startsWith(`${monthKey}-`)
    ? selectedDateKey
    : `${monthKey}-01`;
}
