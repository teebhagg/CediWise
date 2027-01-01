import type { LessonSection } from "@/types/literacy";
import { COLUMN_GAP, isNumericColumn, tableColumnWidths } from "@/utils/lessonTable";
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

type TableSection = Extract<LessonSection, { type: "table" }>;

/** The lesson screen's padding on both sides. */
const PAGE_PADDING = 40;

export function ContentTable({ section }: { section: TableSection }) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const available = Math.floor(windowWidth) - PAGE_PADDING;
  const { headers, rows, caption } = section;

  const columns = useMemo(() => {
    const widths = tableColumnWidths(headers, rows, available, fontScale).map(Math.floor);
    return widths.map((width, index) => ({
      width,
      paddingRight: index < widths.length - 1 ? COLUMN_GAP : 0,
      numeric: isNumericColumn(rows.map((row) => row[index] ?? "")),
    }));
  }, [available, fontScale, headers, rows]);
  const tableWidth = columns.reduce((total, column) => total + column.width, 0);

  const renderRow = (cells: readonly string[], textStyle: object) =>
    columns.map(({ width, paddingRight, numeric }, index) => (
      <View key={index} style={{ width, paddingRight }}>
        <Text style={[textStyle, numeric && styles.numeric, index === 0 && textStyle === styles.cellText && styles.firstColumn]}>
          {cells[index] ?? ""}
        </Text>
      </View>
    ));

  return (
    <View style={styles.wrapper}>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
      <ScrollView horizontal scrollEnabled={tableWidth > available + 1} bounces={false} indicatorStyle="white">
        <View style={{ width: tableWidth }}>
          <View style={[styles.row, styles.headerRow]}>{renderRow(headers, styles.headerText)}</View>
          {rows.map((row, index) => (
            <View key={index} style={[styles.row, index < rows.length - 1 && styles.rowDivider]}>
              {renderRow(row, styles.cellText)}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginVertical: 12 },
  caption: { marginBottom: 4, color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 15, lineHeight: 22 },
  row: { flexDirection: "row", paddingVertical: 12 },
  headerRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(148,163,184,0.35)" },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: "rgba(148,163,184,0.14)" },
  headerText: { color: "#94A3B8", fontFamily: "Figtree-Medium", fontSize: 13, lineHeight: 18 },
  cellText: { color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
  firstColumn: { color: "#F1F5F9", fontFamily: "Figtree-Medium" },
  numeric: { textAlign: "right", fontVariant: ["tabular-nums"] },
});
