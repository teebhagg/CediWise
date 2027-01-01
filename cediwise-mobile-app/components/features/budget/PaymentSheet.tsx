import { Label } from "heroui-native";
import moment from "moment";
import { useState } from "react";
import { Text, View } from "react-native";

import { AppTextField } from "@/components/AppTextField";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { NativeDateSelection } from "@/components/common/NativeDateSelection";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import type { IncomePayment } from "@/stores/incomePaymentsStore";
import { checkPaymentForm, NOTE_MAX, PAYER_MAX, type PaymentErrors, type PaymentFields } from "@/utils/incomePayments";

const YMD = "YYYY-MM-DD";

type Props = {
  isOpen: boolean;
  /** Null to add a new payment. */
  payment: IncomePayment | null;
  /** First day of the first varying-pay month. */
  earliest: string;
  onClose: () => void;
  /** Resolves false when nothing was saved, which keeps the form open. */
  onSave: (fields: PaymentFields) => Promise<boolean>;
  onRemove: () => void;
};

export function PaymentSheet({ isOpen, payment, earliest, onClose, onSave, onRemove }: Props) {
  const title = !payment ? "Add payment" : payment.kind === "opening" ? "Starting money" : "Edit payment";
  return (
    <CustomBottomSheet title={title} isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} initialDetent="large" iosFormSheet>
      {isOpen ? <PaymentForm key={payment?.id ?? "new"} payment={payment} earliest={earliest} onSave={onSave} onRemove={onRemove} /> : null}
    </CustomBottomSheet>
  );
}

function PaymentForm({ payment, earliest, onSave, onRemove }: Pick<Props, "payment" | "earliest" | "onSave" | "onRemove">) {
  const opening = payment?.kind === "opening";
  const [amount, setAmount] = useState(payment ? String(payment.amountReceived) : "");
  const [date, setDate] = useState(payment ? moment(payment.receivedOn, YMD).toDate() : new Date());
  const [payer, setPayer] = useState(payment?.payer ?? "");
  const [tax, setTax] = useState(payment?.taxWithheld == null ? "" : String(payment.taxWithheld));
  const [note, setNote] = useState(payment?.note ?? "");
  const [errors, setErrors] = useState<PaymentErrors>({});
  const [saving, setSaving] = useState(false);

  /** Changing a field clears its message. */
  const edit = <T,>(field: keyof PaymentErrors, change: (value: T) => void) => (value: T) => {
    change(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const submit = async () => {
    if (saving) return;
    const result = checkPaymentForm(
      { amount, receivedOn: moment(date).format(YMD), tax, payer, note },
      { kind: opening ? "opening" : "payment", earliest, today: moment().format(YMD) },
    );
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      await onSave(result.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 20 }}>
      <AppTextField
        label={opening ? "Money you had when you started (₵)" : "Amount you received (₵)"}
        value={amount} onChangeText={edit("amount", setAmount)} keyboardType="decimal-pad" placeholder="800" error={errors.amount}
      />
      {opening ? null : (
        <>
          <View style={{ gap: 8 }}>
            <Label>When did it arrive?</Label>
            <NativeDateSelection value={date} onChange={edit("receivedOn", setDate)} minimumDate={moment(earliest, YMD).toDate()} maximumDate={new Date()} />
            {errors.receivedOn ? <Text accessibilityLiveRegion="polite" className="text-red-400 text-sm">{errors.receivedOn}</Text> : null}
          </View>
          <AppTextField label="Who paid you? (optional)" value={payer} onChangeText={setPayer} maxLength={PAYER_MAX} />
          <AppTextField
            label="Tax they held back (₵, optional)" value={tax} onChangeText={edit("tax", setTax)}
            keyboardType="decimal-pad" placeholder="60" error={errors.tax}
          />
        </>
      )}
      <AppTextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={NOTE_MAX} />
      <PrimaryButton loading={saving} onPress={() => void submit()}>{payment ? "Save changes" : "Add payment"}</PrimaryButton>
      {payment && !opening ? <SecondaryButton disabled={saving} onPress={onRemove}>Remove payment</SecondaryButton> : null}
    </View>
  );
}
