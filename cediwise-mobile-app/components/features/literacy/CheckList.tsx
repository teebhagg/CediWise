import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Check } from "lucide-react-native";
import { Text, View } from "react-native";

/** What a module teaches, before and after it is finished. */
export function CheckList({ title, items }: { title: string; items: string[] }) {
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={projectStyles.heading}>{title}</Text>
      {items.map((item) => (
        <View key={item} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ paddingTop: 3 }}><Check size={18} color="#34D399" /></View>
          <Text style={[projectStyles.body, { flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
}
