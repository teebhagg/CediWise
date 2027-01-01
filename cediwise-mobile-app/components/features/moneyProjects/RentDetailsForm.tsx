import { AppTextField } from "@/components/AppTextField";
import { NativeDateSelection } from "@/components/common/NativeDateSelection";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { ProjectDetails } from "@/hooks/useRentProject";
import { parseAmount } from "@/utils/moneyProjects/rentAdvance";
import { Label } from "heroui-native";
import moment from "moment";
import { useState } from "react";
import { Text, View } from "react-native";
import { projectStyles as styles } from "./projectStyles";

type Errors = { rent?: string; months?: string; saved?: string; due?: string };

export function RentDetailsForm({ initial, submitLabel, onSubmit }: {
  initial: { monthlyRent: number | null; advanceMonths: number; savedBefore: number; dueDate: string | null };
  submitLabel: string;
  onSubmit: (details: ProjectDetails) => void;
}) {
  const [rent, setRent] = useState(initial.monthlyRent ? String(initial.monthlyRent) : "");
  const [months, setMonths] = useState(String(initial.advanceMonths));
  const [saved, setSaved] = useState(initial.savedBefore ? String(initial.savedBefore) : "");
  const [due, setDue] = useState(initial.dueDate ? moment(initial.dueDate).toDate() : moment().add(6, "months").toDate());
  const [errors, setErrors] = useState<Errors>({});

  /** Typing in a field clears its message. */
  const edit = (field: keyof Errors, change: (value: string) => void) => (value: string) => {
    change(value);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const submit = () => {
    const monthlyRent = parseAmount(rent);
    const advanceMonths = /^\d{1,2}$/.test(months.trim()) ? Number(months) : 0;
    const savedBefore = saved.trim() ? parseAmount(saved) : 0;
    const next: Errors = {};
    if (!monthlyRent) next.rent = "Enter your rent for one month, like 500.";
    if (advanceMonths < 1 || advanceMonths > 60) next.months = "Enter a number of months from 1 to 60.";
    if (savedBefore === null) next.saved = "Enter an amount, like 600, or leave it empty.";
    else if (monthlyRent && advanceMonths && savedBefore >= monthlyRent * advanceMonths) next.saved = "That already covers your advance.";
    if (moment(due).isBefore(moment(), "day")) next.due = "Choose today or a later date.";
    setErrors(next);
    if (Object.keys(next).length > 0 || !monthlyRent || savedBefore === null) return;
    onSubmit({ monthlyRent, advanceMonths, savedBefore, dueDate: moment(due).format("YYYY-MM-DD") });
  };

  return (
    <View style={{ gap: 20 }}>
      <AppTextField label="Rent for one month (₵)" value={rent} onChangeText={edit("rent", setRent)} keyboardType="decimal-pad" placeholder="500" error={errors.rent} />
      <AppTextField label="Months the landlord wants in advance" value={months} onChangeText={edit("months", setMonths)} keyboardType="number-pad" error={errors.months} />
      <View style={{ gap: 8 }}>
        <Label>When is it due?</Label>
        <NativeDateSelection value={due} onChange={setDue} minimumDate={new Date()} />
        {errors.due ? <Text accessibilityLiveRegion="polite" style={styles.error}>{errors.due}</Text> : null}
      </View>
      <AppTextField label="Already saved for it (₵, optional)" value={saved} onChangeText={edit("saved", setSaved)} keyboardType="decimal-pad" placeholder="0" error={errors.saved} />
      <PrimaryButton onPress={submit}>{submitLabel}</PrimaryButton>
    </View>
  );
}
