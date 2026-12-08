import type { DraftSMETransaction, SMETransaction, TransactionType } from "@/types/sme";

export function findSMEReceiptDuplicate(
  transactions: SMETransaction[],
  drafts: DraftSMETransaction[],
  candidate: { type: TransactionType; amount: number | null; description: string; date: string },
  excludedDraftId?: string,
): { description: string; source: "ledger" | "draft" } | null {
  if (!candidate.amount || candidate.amount <= 0) return null;
  const cents = Math.round(candidate.amount * 100);
  const ledgerMatch = transactions.find((transaction) =>
    transaction.type === candidate.type &&
    Math.round(transaction.amount * 100) === cents &&
    transaction.transactionDate === candidate.date
  );
  if (ledgerMatch) return { description: ledgerMatch.description, source: "ledger" };

  const draftMatch = drafts.find((draft) =>
    draft.tempId !== excludedDraftId &&
    draft.type === candidate.type &&
    Math.round(draft.amount * 100) === cents &&
    draft.transactionDate === candidate.date
  );
  if (draftMatch) return { description: draftMatch.description, source: "draft" };

  return null;
}
