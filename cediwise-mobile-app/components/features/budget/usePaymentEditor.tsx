import moment from "moment";
import { useState } from "react";

import { ConfirmModal } from "@/components/ConfirmModal";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useAppToast } from "@/hooks/useAppToast";
import type { useVariableIncome } from "@/hooks/useVariableIncome";
import type { IncomePayment } from "@/stores/incomePaymentsStore";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import { coverMessage, type PaymentFields } from "@/utils/incomePayments";
import { cedis } from "@/utils/moneyProjects/format";
import { uuidv4 } from "@/utils/uuid";
import { PaymentSheet } from "./PaymentSheet";

type Editing = { payment: IncomePayment | null; id: string };

/**
 * Add, edit and remove payments from any screen. Render `sheets` outside the scroll view:
 * inside one, the scroll view takes the sheet's taps while the keyboard is open.
 */
export function usePaymentEditor(income: ReturnType<typeof useVariableIncome>) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<IncomePayment | null>(null);
  const { showSuccess, showError } = useAppToast();

  const save = async (fields: PaymentFields) => {
    if (!editing) return false;
    const existing = editing.payment;
    try {
      const month = await income.save({
        id: editing.id, kind: existing?.kind ?? "payment", createdAt: existing?.createdAt ?? new Date().toISOString(), ...fields,
      });
      setEditing(null);
      // Never the amount, who paid, or the note.
      getPostHogOptional()?.capture(ANALYTICS_EVENTS.incomePaymentSaved, { change: existing ? "edited" : "added" });
      showSuccess(existing ? "Changes saved" : `${cedis(fields.amountReceived)} added`, month ? coverMessage(month) : undefined);
      return true;
    } catch {
      showError("Could not save", "Try again.");
      return false;
    }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await income.remove(removing.id);
      setRemoving(null);
      showSuccess("Payment removed");
    } catch {
      showError("Could not remove it", "Try again.");
    }
  };

  const today = moment().format("YYYY-MM-DD");
  return {
    // The ID is fixed when the form opens, so pressing save twice cannot add two payments.
    add: () => setEditing({ payment: null, id: uuidv4() }),
    open: (payment: IncomePayment) => setEditing({ payment, id: payment.id }),
    sheets: (
      <>
        <PaymentSheet
          isOpen={editing !== null}
          payment={editing?.payment ?? null}
          earliest={income.months.reduce((first, month) => (month.startDate < first ? month.startDate : first), today)}
          onClose={() => setEditing(null)}
          onSave={save}
          onRemove={() => {
            const payment = editing?.payment ?? null;
            setEditing(null);
            setRemoving(payment);
          }}
        />
        <ConfirmModal
          visible={removing !== null}
          title="Remove this payment?"
          description={removing ? `${cedis(removing.amountReceived)} will be taken out of your budget.` : ""}
          confirmLabel="Remove payment"
          onClose={() => setRemoving(null)}
          onConfirm={() => void remove()}
        />
      </>
    ),
  };
}
