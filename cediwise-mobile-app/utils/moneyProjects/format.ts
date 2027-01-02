import { formatCurrency } from "@/utils/formatCurrency";
import moment from "moment";

/** "₵300", or "₵300.50" when there are pesewas. */
export const cedis = (amount: number) => `₵${formatCurrency(amount, Number.isInteger(amount) ? 0 : 2)}`;
export const longDate = (date: string) => moment(date, "YYYY-MM-DD", true).format("D MMMM YYYY");
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
