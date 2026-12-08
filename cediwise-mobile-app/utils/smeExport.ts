/**
 * Export filtered SME transactions as CSV and open the native share sheet.
 */

import type { PaymentMethod, SMETransaction } from "@/types/sme";
import { PAYMENT_METHOD_LABELS } from "@/types/sme";
import { SME_MAX_TRANSACTION_AMOUNT } from "@/utils/smeMoney";
import { cacheDirectory, writeAsStringAsync } from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

function csvCell(value: string | number | boolean): string {
  const raw = String(value);
  const neutralized = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function paymentLabel(m: PaymentMethod | null): string {
  if (!m) return "";
  return PAYMENT_METHOD_LABELS[m] ?? m;
}

function moneyCents(value: number): bigint {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(value);
  const match = /^(-?)(\d+)\.(\d{2})$/.exec(formatted);
  if (!match) throw new Error("Transaction amount could not be formatted to cents.");
  const amount = BigInt(match[2]) * 100n + BigInt(match[3]);
  return match[1] === "-" ? -amount : amount;
}

function formatCents(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

function isExportableTransaction(transaction: SMETransaction): boolean {
  const date = transaction.transactionDate;
  const parsedDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00.000Z`)
    : null;
  return (
    (transaction.type === "income" || transaction.type === "expense") &&
    Number.isFinite(transaction.amount) && transaction.amount > 0 && transaction.amount <= SME_MAX_TRANSACTION_AMOUNT &&
    typeof transaction.description === "string" &&
    typeof transaction.category === "string" &&
    parsedDate !== null && Number.isFinite(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date &&
    Number.isFinite(transaction.vatAmount ?? 0) && Math.abs(transaction.vatAmount ?? 0) <= SME_MAX_TRANSACTION_AMOUNT
  );
}

function buildCsvRows(
  transactions: SMETransaction[],
  businessName: string,
  filterSummaryLines: readonly string[],
  ledgerTransactionCount: number,
): string {
  const exportedAt = new Date();
  const dateLabel = exportedAt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const exportable = transactions.filter(isExportableTransaction);
  const invalidCount = transactions.length - exportable.length;
  const count = exportable.length;
  const reportedLedgerCount = Number.isFinite(ledgerTransactionCount)
    ? Math.max(transactions.length, Math.trunc(ledgerTransactionCount))
    : transactions.length;
  const excludedCount = reportedLedgerCount - transactions.length;
  const displayName = businessName.trim() || "Business";
  const dates = exportable
    .map((transaction) => transaction.transactionDate)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
  const period = dates.length > 0
    ? `${dates[0]} to ${dates[dates.length - 1]}`
    : "No transactions";
  const incomeTotalCents = exportable.reduce(
    (total, transaction) =>
      transaction.type === "income" ? total + moneyCents(transaction.amount) : total,
    0n,
  );
  const expenseTotalCents = exportable.reduce(
    (total, transaction) =>
      transaction.type === "expense" ? total + moneyCents(transaction.amount) : total,
    0n,
  );

  const preamble = [
    "CediWise — Business transactions",
    displayName,
    `Exported ${dateLabel} · ${count} transaction${count === 1 ? "" : "s"}`,
    `Export period: ${period}`,
    "Currency: GHS",
    `Transactions included: ${count}`,
    `Transactions excluded by filters: ${excludedCount}`,
    `Transactions excluded as invalid: ${invalidCount}`,
    `Income total (GHS): ${formatCents(incomeTotalCents)}`,
    `Expense total (GHS): ${formatCents(expenseTotalCents)}`,
    `Net total (GHS): ${formatCents(incomeTotalCents - expenseTotalCents)}`,
    "",
  ].map((line) => csvCell(line));

  const filterBlock = [
    "Filters applied (same as on screen)",
    ...filterSummaryLines,
    "",
  ].map((line) => csvCell(line));

  const headers = [
    "Date",
    "Type",
    "Description",
    "Category",
    "Amount (GHS)",
    "VAT Applicable",
    "VAT Amount (GHS)",
    "Payment Method",
    "Notes",
  ];
  const lines = [...preamble, ...filterBlock, headers.map(csvCell).join(",")];

  for (const t of exportable) {
    const row = [
      csvCell(t.transactionDate),
      csvCell(t.type === "income" ? "Income" : "Expense"),
      csvCell(t.description),
      csvCell(t.category),
      formatCents(moneyCents(t.amount)),
      csvCell(t.vatApplicable ? "Yes" : "No"),
      formatCents(moneyCents(t.vatAmount ?? 0)),
      csvCell(paymentLabel(t.paymentMethod)),
      csvCell(t.notes ?? ""),
    ];
    lines.push(row.join(","));
  }

  return lines.join("\n");
}

function safeFilenamePart(name: string): string {
  const s = name.replace(/[^\w\-]+/g, "_").replace(/_+/g, "_");
  return s.slice(0, 48) || "business";
}

/**
 * Writes CSV to the app cache dir and invokes the platform share sheet.
 */
export async function exportSMETransactionsCSV(
  transactions: SMETransaction[],
  businessName: string,
  filterSummaryLines: readonly string[],
  ledgerTransactionCount = transactions.length,
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = safeFilenamePart(businessName.trim());
  const filename = `${base}_transactions_${stamp}.csv`;
  const trimmedName = businessName.trim();
  const csv =
    "\uFEFF" +
    buildCsvRows(
      transactions,
      trimmedName || "Business",
      filterSummaryLines,
      ledgerTransactionCount,
    );
  const dir = cacheDirectory;
  if (!dir) {
    throw new Error("Cache directory is not available.");
  }
  const uri = dir.endsWith("/") ? `${dir}${filename}` : `${dir}/${filename}`;

  await writeAsStringAsync(uri, csv, {
    encoding: "utf8",
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error(
      "Sharing isn't available on this device, so the export sheet can't open.",
    );
  }

  await Sharing.shareAsync(uri, {
    mimeType: "text/csv",
    dialogTitle: "Export transactions",
    UTI: "public.comma-separated-values-text",
  });
}
