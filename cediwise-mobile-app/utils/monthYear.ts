/** Helpers for the month-and-year filter over YYYY-MM keys. */
export const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

export function monthName(month: string): string {
  return new Date(2000, Number(month) - 1, 1).toLocaleString("en-GB", { month: "long" });
}

/** `months` are the keys that have data; every month stays on the wheel, as in the system picker. */
export function splitMonthKeys(months: string[], value: string) {
  const [year = "", month = ""] = value.split("-");
  const years = [...new Set(months.map((key) => key.slice(0, 4)))].sort();
  return { year, month, years, hasData: months.includes(value) };
}
