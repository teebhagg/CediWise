import { useState } from "react";
import { Text, View } from "react-native";

import { AppTextField } from "@/components/AppTextField";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { BucketChip } from "@/components/features/budget/BucketChip";
import { Button } from "@/components/PlatformButton";
import type { IncomeSourceType } from "@/types/budget";

type Props = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  setName: (v: string) => void;
  type: IncomeSourceType;
  setType: (v: IncomeSourceType) => void;
  amount: string;
  setAmount: (v: string) => void;
  applyDeductions: boolean;
  setApplyDeductions: (v: boolean) => void;
  onSave: () => Promise<void>;
};

export function AddIncomeSheet(props: Props) {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await props.onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <CustomBottomSheet
      title="Add income"
      isOpen={props.isOpen}
      onOpenChange={props.onOpenChange}
      initialDetent="large"
    >
      <View className="gap-4">
        <AppTextField
          label="Name"
          value={props.name}
          onChangeText={props.setName}
          placeholder="Primary Salary"
          returnKeyType="done"
        />
        <View className="gap-2">
          <Text className="text-slate-400 text-sm">Type</Text>
          <View className="flex-row gap-3">
            <BucketChip label="Primary" active={props.type === "primary"} onPress={() => props.setType("primary")} />
            <BucketChip label="Side" active={props.type === "side"} onPress={() => props.setType("side")} />
          </View>
        </View>
        <AppTextField
          label="Monthly amount (GHS)"
          value={props.amount}
          onChangeText={props.setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        {props.type === "primary" ? (
          <Button variant="secondary" onPress={() => props.setApplyDeductions(!props.applyDeductions)}>
            {`Apply SSNIT/PAYE deductions: ${props.applyDeductions ? "On" : "Off"}`}
          </Button>
        ) : null}
        <PrimaryButton onPress={save} disabled={saving}>
          {saving ? "Saving…" : "Add income"}
        </PrimaryButton>
      </View>
    </CustomBottomSheet>
  );
}
