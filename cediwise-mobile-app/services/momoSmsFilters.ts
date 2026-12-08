import {
  isAlwaysIncludedMoMoNetwork,
  MOMO_SENDER_ALIASES,
} from "../constants/smsImport";
import {
  extractFirstGhsAmount,
  hasOnlyWellFormedGhsAmounts,
  parseGhsAmountToPesewas,
} from "./momoSmsAmount";

export type MoMoSmsMessage = {
  address?: string | null;
  body: string;
  date: number;
};

/**
 * Successful wallet-outflow patterns aligned with the server parser.
 * Matching requires a recognised Ghana MoMo sender as well as a provider-specific
 * transaction body, so unrelated messages never leave the device.
 */
const MTN_TRANSACTION_PATTERNS = [
  /Payment\s+made\s+for\s+GHS\s*[\d,.]+/i,
  /Payment\s+for\s+GHS\s*[\d,.]+/i,
  /You\s+have\s+successfully\s+purchased\s+GHS\s*[\d,.]+/i,
  /Cash\s+Out\s+of\s+GHS\s*[\d,.]+/i,
  /You\s+have\s+paid\s+GHS\s*[\d,.]+/i,
  /Your\s+payment\s+of\s+GHS\s*[\d,.]+\s+to\s+.+?\s+has\s+been(?:\s+successfully)?\s+completed/i,
] as const;

const TELECEL_TRANSACTION_PATTERNS = [
  /\d{10,}\s+Confirmed\.\s*GHS\s*[\d,.]+\s+sent\s+to/i,
  /You\s+have\s+sent\s+GHS\s*[\d,.]+/i,
  /GHS\s*[\d,.]+\s+sent\s+to\s+/i,
  /Vodafone\s+Cash.*?GHS\s*[\d,.]+\s*(?:sent|paid|debited)/i,
] as const;

const AT_MONEY_TRANSACTION_PATTERNS = [
  /You\s+have\s+sent\s+GHS\s*[\d,.]+/i,
  /Payment\s+made\s+for\s+GHS\s*[\d,.]+/i,
  /Your\s+payment\s+of\s+GHS\s*[\d,.]+\s+to\s+.+?\s+has\s+been(?:\s+successfully)?\s+completed/i,
  /GHS\s*[\d,.]+\s+(?:sent|paid|debited)\s+to\s+/i,
  /Cash\s+Out\s+of\s+GHS\s*[\d,.]+/i,
] as const;

const TRANSACTION_PATTERNS = [
  ...MTN_TRANSACTION_PATTERNS,
  ...TELECEL_TRANSACTION_PATTERNS,
  ...AT_MONEY_TRANSACTION_PATTERNS,
] as const;

const OTP_PATTERNS = [
  /\bOTP\b/i,
  /verification\s+code/i,
  /one[\s-]?time\s+password/i,
] as const;
const STATUS_PATTERNS = [
  /\b(?:failed|declined|unsuccessful|pending|processing|cancelled|canceled)\b/i,
] as const;
const REVERSAL_PATTERN = /\b(?:reversal|reversed)\b/i;
const REVERSAL_REFERENCE_PATTERN = /\b(?:original\s+(?:transaction\s+)?(?:id|reference)|reversal\s+of\s+(?:transaction\s+)?(?:id|reference))\s*[:#]?\s*[A-Z0-9-]{4,}/i;

type SenderProvider = "mtn_momo" | "telecel_cash" | "at_money" | "unknown";

export function normalizeSmsAddress(address: string | undefined | null): string {
  return (address ?? "").trim();
}

/**
 * Match case-insensitively while preserving punctuation. Only the explicit
 * space and hyphen variants in the allowlist are accepted.
 */
export function canonicalizeSmsSender(address: string | undefined | null): string {
  const value = address ?? "";
  // Carrier sender names are ASCII. Reject invisible controls and Unicode
  // lookalikes instead of stripping them into a trusted ASCII identifier.
  if (/[\u0000-\u001f\u007f]/u.test(value) || /[^\x00-\x7f]/u.test(value)) {
    return "";
  }
  const canonical = value.trim().toUpperCase().replace(/ {2,}/g, " ");
  if (!/^[A-Z0-9]+(?:[ -]+[A-Z0-9]+)*$/.test(canonical)) return "";
  return canonical;
}

/**
 * Drop free-text reference fields so words or amounts quoted there ("goods received",
 * "Payment for GHS 1.00") cannot change the direction or the principal. The field runs to the end
 * of the sentence, so a decimal point inside it ("12.50") does not end it early.
 */
export function stripReferenceText(body: string): string {
  return body.replace(/\bRef(?:erence)?\s*:.*?(?:\.(?=\s|$)|$)/gi, " ");
}

// Drops the free-text recipient/sender name after "to" / "from" so keywords inside a merchant
// name ("CASH INN", "PENDING CO", "BILL ARTS") cannot decide the event type. "to bank" and
// "to own/wallet" are kept because they are transaction wording, not names. The name stops before
// a status clause ("to MELCOM failed due to ...", "to MELCOM is pending ...") and that clause is
// kept, so a failed or pending payment is still recognised as one.
export function withoutPartyName(body: string): string {
  return body.replace(
    /\b(to|from)\s+(?!bank\b|own\b|wallet\b)[^.]*?(?=\s+(?:is\s+|has\s+been\s+|was\s+)?(?:failed|declined|unsuccessful|pending|processing|cancelled|canceled)\b|\.(?:\s|$)|\s+on\s|$)/gi,
    "$1 ",
  );
}

export function normalizeSmsBody(body: string | undefined | null): string {
  return (body ?? "")
    .replace(/GH[₵¢]/gi, "GHS")
    .replace(/\bGHC\b/gi, "GHS")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The Shortcut sender for pasted text, but only while that text is still the Shortcut message.
 * Whitespace-only edits keep it; replacing the message drops it, so a sender is never attached to
 * a different SMS.
 */
export function resolvePastedSender(
  source: { sender: string; body: string } | null,
  pastedText: string,
): string | undefined {
  if (!source || !source.sender) return undefined;
  return normalizeSmsBody(pastedText) === source.body ? source.sender : undefined;
}

export function isLikelyMoMoSender(address: string): boolean {
  return inferMoMoSender(address) !== "unknown";
}

/** Inbox scan always includes every supported network. Stored flags are ignored. */
export function isScanEligibleSender(address: string | undefined | null): boolean {
  return isAlwaysIncludedMoMoNetwork(inferMoMoSender(address ?? ""));
}

/**
 * Identify the network from the message text when no sender name was supplied.
 * Distinctive sentences are checked before shared ones.
 */
const BODY_STRUCTURE_RULES: {
  provider: Exclude<SenderProvider, "unknown">;
  re: RegExp;
}[] = [
  { provider: "telecel_cash", re: /\d{10,}\s+Confirmed\.\s*GHS/i },
  { provider: "mtn_momo", re: /You\s+have\s+successfully\s+purchased\s+GHS/i },
  { provider: "mtn_momo", re: /Payment\s+for\s+GHS/i },
  { provider: "mtn_momo", re: /Payment\s+made\s+for\s+GHS/i },
  { provider: "mtn_momo", re: /You\s+have\s+paid\s+GHS/i },
  { provider: "mtn_momo", re: /Your\s+payment\s+of\s+GHS/i },
  { provider: "mtn_momo", re: /Cash\s+Out\s+of\s+GHS/i },
  { provider: "at_money", re: /You\s+have\s+sent\s+GHS/i },
  { provider: "telecel_cash", re: /GHS\s*[\d,.]+\s+sent\s+to/i },
];

export function inferMoMoProviderFromContent(
  address: string | undefined | null,
  body: string | undefined | null,
): SenderProvider {
  if (address) return inferMoMoSender(address);
  const text = normalizeSmsBody(body);
  const confirmId = BODY_STRUCTURE_RULES[0];
  if (confirmId && confirmId.re.test(text)) return confirmId.provider;
  const fromBodyName = inferMoMoSender(text);
  if (fromBodyName !== "unknown") return fromBodyName;
  return BODY_STRUCTURE_RULES.slice(1).find((rule) => rule.re.test(text))?.provider ?? "unknown";
}

export function inferMoMoSender(address: string): SenderProvider {
  const canonical = canonicalizeSmsSender(address);
  if (!canonical) return "unknown";
  for (const [provider, aliases] of Object.entries(MOMO_SENDER_ALIASES) as [
    Exclude<SenderProvider, "unknown">,
    readonly string[],
  ][]) {
    if (aliases.some((alias) => canonicalizeSmsSender(alias) === canonical)) return provider;
  }
  return "unknown";
}

function patternsForSender(provider: SenderProvider) {
  if (provider === "mtn_momo") return MTN_TRANSACTION_PATTERNS;
  if (provider === "telecel_cash") return TELECEL_TRANSACTION_PATTERNS;
  if (provider === "at_money") return AT_MONEY_TRANSACTION_PATTERNS;
  return TRANSACTION_PATTERNS;
}

export function isMoMoTransactionBody(body: string, sender?: string): boolean {
  const text = normalizeSmsBody(body);
  if (text.length < 20) return false;
  const isReversal = REVERSAL_PATTERN.test(text);
  // Status words inside a free-text reference ("Reference: pending invoice") do not make a
  // successful payment pending, and amounts quoted there are not the transaction amount.
  const withoutReference = stripReferenceText(text);
  const hasCurrency = /\bGHS/i.test(text);
  if (hasCurrency && !hasOnlyWellFormedGhsAmounts(withoutReference)) return false;
  const firstAmount = hasCurrency ? extractFirstGhsAmount(isReversal ? text : withoutReference) : null;
  if (hasCurrency && firstAmount == null && !isReversal) return false;
  const firstAmountPesewas = firstAmount == null ? null : parseGhsAmountToPesewas(firstAmount);
  if (firstAmount != null && firstAmountPesewas == null) return false;
  if (!isReversal && firstAmountPesewas != null && firstAmountPesewas <= 0) return false;
  if (!hasCurrency && !(isReversal && REVERSAL_REFERENCE_PATTERN.test(text))) return false;
  const provider = sender ? inferMoMoSender(normalizeSmsAddress(sender)) : "unknown";
  if (sender && provider === "unknown") return false;
  // Status words inside a merchant or recipient name ("PENDING CO") do not make it pending either.
  const statusText = withoutPartyName(withoutReference);
  if (
    OTP_PATTERNS.some((pattern) => pattern.test(withoutReference)) ||
    STATUS_PATTERNS.some((pattern) => pattern.test(statusText))
  ) {
    return false;
  }
  if (isReversal) return true;
  if (!patternsForSender(provider).some((pattern) => pattern.test(text))) return false;
  return true;
}

/** True when the SMS is a recognised MTN, Telecel, or AT Money wallet-outflow alert. */
export function isLikelyMoMoSms(message: {
  address?: string | null;
  body: string;
}): boolean {
  return (
    isLikelyMoMoSender(message.address ?? "") &&
    isMoMoTransactionBody(message.body, message.address ?? undefined)
  );
}

export function filterMoMoSmsMessages<T extends MoMoSmsMessage>(
  messages: T[],
  options: { minDateMs: number; maxDateMs?: number },
): T[] {
  const maxDateMs = options.maxDateMs ?? Date.now();
  return messages
    .filter((row) => {
      if (!Number.isFinite(row.date) || row.date <= 0) return false;
      if (row.date < options.minDateMs || row.date > maxDateMs) return false;
      return isLikelyMoMoSms(row);
    })
    .sort((a, b) => b.date - a.date);
}

export function buildLiveImportDedupeKey(message: MoMoSmsMessage): string {
  return `${normalizeSmsAddress(message.address)}:${normalizeSmsBody(message.body)}`;
}
