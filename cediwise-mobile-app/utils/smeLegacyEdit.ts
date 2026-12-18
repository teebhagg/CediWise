import type { SMETransaction } from "@/types/sme";

export function isUnchangedSMELegacyAmount(
  amountText: string,
  transaction: Pick<SMETransaction, "amount" | "vatApplicable">,
  vatApplicable: boolean,
): boolean {
  return amountText === String(transaction.amount) && vatApplicable === transaction.vatApplicable;
}

export function didSMEVatInputsChange(
  transaction: Pick<SMETransaction, "amount" | "vatApplicable">,
  changes: Pick<Partial<SMETransaction>, "amount" | "vatApplicable">,
): boolean {
  return (
    (changes.amount !== undefined && changes.amount !== transaction.amount) ||
    (changes.vatApplicable !== undefined && changes.vatApplicable !== transaction.vatApplicable)
  );
}
