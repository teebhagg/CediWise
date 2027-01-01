import * as Haptics from "expo-haptics";
import { Briefcase, ChevronRight, Trash2, Wallet } from "lucide-react-native";
import { Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Button } from "@/components/PlatformButton";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { IncomeSource } from "@/types/budget";
import { formatCurrency } from "@/utils/formatCurrency";
import { Kwadwo } from "@/components/mascot/Kwadwo";

type Props = {
  sources: IncomeSource[];
  onAdd: () => void;
  onEdit: (source: IncomeSource) => void;
  onDelete: (source: { id: string; name: string }) => void;
};

const tap = () => void Haptics.selectionAsync().catch(() => {});

/** Monthly total first, then one tappable row per source, grouped by type. */
export function IncomeSourcesView({ sources, onAdd, onEdit, onDelete }: Props) {
  const total = sources.reduce((sum, source) => sum + source.amount, 0);
  const groups = [
    { title: "Primary", items: sources.filter((s) => s.type === "primary") },
    { title: "Side income", items: sources.filter((s) => s.type !== "primary") },
  ].filter((group) => group.items.length > 0);

  return (
    <View className="gap-4">
      <Card className="gap-1 border-emerald-500/20">
        <Text className="text-slate-400 text-sm">Monthly total, as entered</Text>
        <Text className="text-white text-4xl font-bold">₵{formatCurrency(total)}</Text>
        <Text className="text-slate-400 text-sm">
          {sources.length} {sources.length === 1 ? "source" : "sources"}
        </Text>
      </Card>

      {groups.map((group) => (
        <View key={group.title} className="gap-3">
          <Text className="text-slate-300 text-sm font-semibold">{group.title}</Text>
          {group.items.map((source) => {
            const Icon = source.type === "primary" ? Briefcase : Wallet;
            return (
              <Card key={source.id} padding="sm" className="flex-row items-center gap-3">
                <Pressable
                  className="flex-1 flex-row items-center gap-3 min-h-[44px]"
                  onPress={() => {
                    tap();
                    onEdit(source);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${source.name}, ₵${formatCurrency(source.amount)} per month. Edit`}
                >
                  <View className="w-11 h-11 rounded-full bg-emerald-500/10 items-center justify-center">
                    <Icon size={20} color="#34D399" />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-white text-base font-medium" numberOfLines={2}>
                      {source.name}
                    </Text>
                    <Text className="text-slate-300 text-sm mt-0.5">
                      ₵{formatCurrency(source.amount)} / month
                    </Text>
                    {source.type === "primary" ? (
                      <Text className="text-slate-500 text-xs mt-0.5">
                        SSNIT/PAYE deductions {source.applyDeductions ? "on" : "off"}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight size={18} color="#64748B" />
                </Pressable>
                <Button
                  isIconOnly
                  variant="danger-soft"
                  onPress={() => {
                    tap();
                    onDelete({ id: source.id, name: source.name });
                  }}
                  accessibilityLabel={`Remove ${source.name}`}
                  className="w-[44px] h-[44px] min-w-[44px] min-h-[44px]"
                >
                  <Trash2 size={18} color="#f87171" />
                </Button>
              </Card>
            );
          })}
        </View>
      ))}

      {sources.length === 0 ? (
        <Card className="items-center gap-3">
          <Kwadwo mood="resting" size={112} />
          <Text className="text-white text-base font-semibold">No income yet</Text>
          <Text className="text-slate-400 text-sm text-center">
            Add your salary or a side hustle so budget limits match what you earn.
          </Text>
        </Card>
      ) : null}

      <PrimaryButton onPress={onAdd}>Add income source</PrimaryButton>
    </View>
  );
}
