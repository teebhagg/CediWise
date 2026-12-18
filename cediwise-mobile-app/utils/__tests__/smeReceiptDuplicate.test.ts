import type { SMETransaction } from "@/types/sme";
import { findSMEReceiptDuplicate } from "../smeReceiptDuplicate";

const existing: SMETransaction = {
  id: "receipt-1",
  userId: "user-1",
  type: "expense",
  amount: 380,
  description: "Corner Cafe",
  category: "Meals",
  transactionDate: "2026-09-18",
  paymentMethod: "card",
  vatApplicable: false,
  vatAmount: 0,
  notes: null,
  createdAt: "2026-09-18T12:00:00Z",
  updatedAt: "2026-09-18T12:00:00Z",
};

describe("findSMEReceiptDuplicate", () => {
  it("flags same-direction, amount and date despite OCR merchant wording differences", () => {
    expect(findSMEReceiptDuplicate([existing], [], {
      type: "expense", amount: 380, description: "Other merchant", date: "2026-09-18",
    })).toEqual({ description: existing.description, source: "ledger" });
  });

  it("does not flag a different date, amount, direction, or merchant", () => {
    expect(findSMEReceiptDuplicate([existing], [], { type: "expense", amount: 380, description: "Corner Cafe", date: "2026-09-19" })).toBeNull();
    expect(findSMEReceiptDuplicate([existing], [], { type: "expense", amount: 381, description: "Corner Cafe", date: "2026-09-18" })).toBeNull();
    expect(findSMEReceiptDuplicate([existing], [], { type: "income", amount: 380, description: "Corner Cafe", date: "2026-09-18" })).toBeNull();
  });

  it("includes pending drafts in duplicate detection", () => {
    expect(findSMEReceiptDuplicate([], [{ tempId: "draft-1", type: "expense", amount: 380, description: "Cafe", category: "Meals", transactionDate: "2026-09-18", paymentMethod: null, vatApplicable: false, vatAmount: 0, notes: null }], {
      type: "expense", amount: 380, description: "Corner Cafe", date: "2026-09-18",
    })).toEqual({ description: "Cafe", source: "draft" });
  });

  it("does not flag the draft currently being edited as its own duplicate", () => {
    const draft = { tempId: "draft-edit", type: "expense" as const, amount: 380, description: "Cafe", category: "Meals", transactionDate: "2026-09-18", paymentMethod: null, vatApplicable: false, vatAmount: 0, notes: null };
    expect(findSMEReceiptDuplicate([], [draft], {
      type: "expense", amount: 380, description: "Cafe", date: "2026-09-18",
    }, draft.tempId)).toBeNull();
  });

  it("ignores an incomplete amount", () => {
    expect(findSMEReceiptDuplicate([existing], [], { type: "expense", amount: null, description: "Corner Cafe", date: "2026-09-18" })).toBeNull();
  });
});
