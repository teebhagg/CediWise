import { smoothCorners } from "@/constants/radius";
import { cedis } from "@/utils/moneyProjects/format";
import type { RentMonth } from "@/utils/moneyProjects/rentAdvance";
import moment from "moment";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

const SPOKEN = { saved: "saved", missed: "nothing saved", now: "planned this month", ahead: "planned" };

/** The whole project at a glance: a tile for each month, solid once money has been put aside. */
export function RentMonths({ months }: { months: RentMonth[] }) {
  // Large text needs wider tiles for amounts to stay on one line.
  const columns = useWindowDimensions().fontScale > 1.3 ? 2 : 3;
  const rows = Array.from({ length: Math.ceil(months.length / columns) }, (_, row) =>
    Array.from({ length: columns }, (_, column) => months[row * columns + column] ?? null));
  return (
    <View style={styles.grid}>
      {rows.map((row, index) => (
        <View key={row[0]?.month ?? index} style={styles.row}>
          {row.map((item, column) => item ? (
            <View
              key={item.month}
              accessible
              accessibilityLabel={`${moment(item.month, "YYYY-MM").format("MMMM YYYY")}, ${item.amount > 0 ? `${cedis(item.amount)} ` : ""}${SPOKEN[item.state]}`}
              style={[styles.tile, item.state === "saved" && styles.saved, item.state === "now" && styles.now]}
            >
              <Text style={[styles.month, item.state === "saved" && styles.onGreen]}>{moment(item.month, "YYYY-MM").format("MMM")}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.amount, item.state === "saved" && styles.onGreen, item.state === "now" && styles.nowText]}>
                {item.state === "missed" ? "None" : cedis(item.amount)}
              </Text>
            </View>
          ) : <View key={`empty-${column}`} style={styles.empty} />)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, borderRadius: 20, ...smoothCorners, paddingVertical: 14, paddingHorizontal: 14, gap: 2, backgroundColor: "#121621", borderWidth: 1, borderColor: "#121621" },
  empty: { flex: 1 },
  saved: { backgroundColor: "#10B981", borderColor: "#10B981" },
  now: { borderColor: "#34D399" },
  month: { fontSize: 14, lineHeight: 19, fontFamily: "Figtree-Regular", color: "#94A3B8" },
  amount: { fontSize: 17, lineHeight: 23, fontFamily: "Figtree-Bold", color: "#CBD5E1", fontVariant: ["tabular-nums"] },
  nowText: { color: "#34D399" },
  onGreen: { color: "#000000" },
});
