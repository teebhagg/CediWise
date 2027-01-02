import moment from "moment";

import type { useVariableIncome } from "@/hooks/useVariableIncome";
import type { IncomePayment } from "@/stores/incomePaymentsStore";
import { taxHeldBack } from "@/utils/incomePayments";
import { IncomePaymentsView, type IncomeMonth } from "./IncomePaymentsView";

/** The Income screen's content for people whose pay varies. */
export function IncomePaymentsSection({ income, current, onAdd, onOpen, onAskLeft, onAskBudget }: {
  income: ReturnType<typeof useVariableIncome>;
  current: IncomeMonth;
  onAdd: () => void;
  onOpen: (payment: IncomePayment) => void;
  onAskLeft: () => void;
  onAskBudget: () => void;
}) {
  const year = moment().format("YYYY");
  const notice = income.changeRefused
    ? "We couldn’t save your last change, so it was undone. Check the payment and try again."
    : income.loadFailed ? "We couldn’t check for updates. Showing what’s saved on this phone." : null;
  return (
    <IncomePaymentsView
      months={income.months}
      current={current}
      ready={income.hasPayments}
      payments={income.payments}
      taxThisYear={taxHeldBack(income.payments, year)}
      year={year}
      notice={notice}
      onAdd={onAdd}
      onOpen={onOpen}
      onAskLeft={onAskLeft}
      onAskBudget={onAskBudget}
    />
  );
}
