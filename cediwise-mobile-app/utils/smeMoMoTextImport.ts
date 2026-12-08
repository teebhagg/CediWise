import type { DraftSMETransaction } from "@/types/sme";
import { SME_MAX_TRANSACTION_AMOUNT } from "@/utils/smeMoney";
import { previewSmsExpense } from "@/services/momoSmsExpensePreview";
import type { MoMoSmsMessage } from "@/services/momoSmsFilters";

export type ParsedSMEMoMoDraft = Omit<DraftSMETransaction, "tempId">;

/** Parse pasted, one-message-per-line MoMo alerts into drafts; never persists or submits them. */
export function parseSMEMoMoText(text: string, options: { now?: Date; expenseCategory?: string; incomeCategory?: string } = {}): ParsedSMEMoMoDraft[] {
  const now = options.now ?? new Date();
  const transactionDate = now.toISOString().slice(0, 10);
  const expenseCategory = options.expenseCategory?.trim() || "Uncategorized";
  const incomeCategory = options.incomeCategory?.trim() || "Uncategorized";
  const statementDrafts = parseStatementCsv(text, { expenseCategory, incomeCategory });
  if (statementDrafts !== null) return statementDrafts;
  const drafts: ParsedSMEMoMoDraft[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const body = rawLine.trim();
    if (!body) continue;
    const message: MoMoSmsMessage = { address: "", body, date: now.getTime() };
    const preview = previewSmsExpense(message);
    if (!preview || preview.classification !== "expense") continue;
    drafts.push({
      type: "expense",
      amount: preview.amount,
      description: preview.description,
      category: expenseCategory,
      transactionDate,
      paymentMethod: "momo",
      vatApplicable: false,
      vatAmount: 0,
      notes: `Imported from pasted MoMo message. Review date and details.`,
    });
  }
  return drafts;
}

function parseStatementCsv(
  text: string,
  categories: { expenseCategory: string; incomeCategory: string },
): ParsedSMEMoMoDraft[] | null {
  const statementText = text.trimStart();
  const firstLine = statementText.split(/\r\n|\r|\n/, 1)[0] ?? "";
  const headerRow = parseCsv(firstLine)?.[0];
  if (!headerRow) return null;
  const headers = headerRow.map((value) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
  const find = (names: string[]) => headers.findIndex((header) => names.includes(header));
  const dateIndex = find(["date", "transactiondate", "txdate"]);
  const descriptionIndex = find(["description", "transactiondescription", "details", "transactiondetails", "narration", "merchant", "recipient"]);
  const amountIndex = find(["amount", "amountghs", "transactionamount", "transactionamountghs", "value", "valueghs"]);
  const debitIndex = find(["debit", "debitghs", "debitamount", "withdrawal", "withdrawals"]);
  const creditIndex = find(["credit", "creditghs", "creditamount", "deposit", "deposits"]);
  const typeIndex = find(["type", "transactiontype", "direction", "drcr"]);
  const categoryIndex = find(["category"]);
  const isStatementHeader = statementText.includes(",") && dateIndex >= 0 && descriptionIndex >= 0 &&
    (amountIndex >= 0 || debitIndex >= 0 || creditIndex >= 0);
  if (!isStatementHeader) return null;
  const rows = parseCsv(statementText);
  if (!rows || rows.length < 2) return [];
  if (dateIndex < 0 || descriptionIndex < 0 || (amountIndex < 0 && debitIndex < 0 && creditIndex < 0)) return [];

  const drafts: ParsedSMEMoMoDraft[] = [];
  for (const row of rows.slice(1)) {
    if (row.every((value) => !value.trim())) continue;
    if (row.length !== headers.length) continue;
    const amountText = amountIndex >= 0 ? row[amountIndex] ?? "" : "";
    const debitText = debitIndex >= 0 ? row[debitIndex] ?? "" : "";
    const creditText = creditIndex >= 0 ? row[creditIndex] ?? "" : "";
    const debit = debitIndex >= 0 ? parseSMEAmountText(debitText) : null;
    const credit = creditIndex >= 0 ? parseSMEAmountText(creditText) : null;
    if ((debitText.trim() && debit === null) || (creditText.trim() && credit === null)) continue;
    const parsedAmount = amountIndex >= 0 ? parseSMEAmountText(amountText) : null;
    if (amountText.trim() && parsedAmount === null) continue;
    const explicitDebitCredit = debitIndex >= 0 || creditIndex >= 0;
    let type: "income" | "expense" | null = null;
    let amount = 0;
    const directionText = typeIndex >= 0 ? (row[typeIndex] ?? "").trim().toLowerCase() : "";
    const declaredType = parseDirection(directionText);
    if (typeIndex >= 0 && !declaredType) continue;
    if (explicitDebitCredit) {
      if ((debit ?? 0) > 0 && (credit ?? 0) === 0) { type = "expense"; amount = debit!; }
      if ((credit ?? 0) > 0 && (debit ?? 0) === 0) { type = "income"; amount = credit!; }
      if (declaredType && declaredType !== type) continue;
      const declaredAmount = parsedAmount;
      if (amountText.trim() && declaredAmount !== amount) continue;
    } else {
      amount = parsedAmount ?? 0;
      type = declaredType;
    }
    const transactionDate = parseStatementDate(row[dateIndex] ?? "");
    const description = (row[descriptionIndex] ?? "").trim();
    if (!type || !Number.isFinite(amount) || amount <= 0 || !transactionDate || !description) continue;
    const category = (row[categoryIndex] ?? "").trim() || (type === "income" ? categories.incomeCategory : categories.expenseCategory);
    drafts.push({
      type,
      amount,
      description,
      category,
      transactionDate,
      paymentMethod: "momo",
      vatApplicable: false,
      vatAmount: 0,
      notes: "Imported from pasted MoMo statement CSV. Review date, direction and details.",
    });
  }
  return drafts;
}

function parseCsv(text: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let quoteClosed = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index++; }
      else if (quoted) { quoted = false; quoteClosed = true; }
      else if (!quoteClosed && cell.trim() === "") { cell = ""; quoted = true; }
      else return null;
    } else if (char === "," && !quoted) {
      row.push(cell); cell = ""; quoteClosed = false;
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(cell); rows.push(row); row = []; cell = ""; quoteClosed = false;
    } else {
      if (quoteClosed && !/\s/.test(char)) return null;
      if (quoteClosed) continue;
      cell += char;
    }
  }
  if (quoted) return null;
  if (cell || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.length > 0 ? rows : null;
}

export function parseSMEAmountText(value: string): number | null {
  if (!value.trim()) return null;
  const currencyFree = value.trim()
    .replace(/^(?:GHS|GH₵)\s*/i, "")
    .replace(/\s*(?:GHS|GH₵)$/i, "")
    .trim();
  const match = /^(-)?((?:\d+|\d{1,3}(?:,\d{3})+))(?:\.(\d{1,2}))?$/.exec(currencyFree);
  if (!match) return null;
  const whole = BigInt(match[2]!.replace(/,/g, ""));
  const fraction = BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  let cents = whole * 100n + fraction;
  if (match[1]) cents = -cents;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < BigInt(Number.MIN_SAFE_INTEGER)) return null;
  if (cents === 0n && match[1]) return null;
  const amount = Number(cents) / 100;
  if (!Number.isFinite(amount) || amount > SME_MAX_TRANSACTION_AMOUNT) return null;
  // Validate the exact decimal that JSON will send to Supabase. Multiplying
  // large floating-point values by 100 can round a one-pesewa error away.
  if (decimalNumberToCents(amount) !== cents) return null;
  return amount;
}

export function decimalNumberToCents(value: number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!match) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const fraction = match[3] ?? "";
  const exponent = Number(match[4] ?? 0);
  const digits = BigInt(`${match[2]}${fraction}`);
  const decimalPlaces = fraction.length - exponent;
  if (decimalPlaces <= 2) return sign * digits * 10n ** BigInt(2 - decimalPlaces);
  const divisor = 10n ** BigInt(decimalPlaces - 2);
  if (digits % divisor !== 0n) return null;
  return sign * (digits / divisor);
}

function parseDirection(value: string): "income" | "expense" | null {
  if (/^(debit|dr|expense|withdrawal|outgoing|sent|paid)$/.test(value)) return "expense";
  if (/^(credit|cr|income|deposit|incoming|received)$/.test(value)) return "income";
  return null;
}

function parseStatementDate(value: string): string | null {
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsed = new Date(`${text}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : null;
  }
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const date = new Date(Date.UTC(Number(match[3]), month - 1, day));
  if (date.getUTCFullYear() !== Number(match[3]) || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}
