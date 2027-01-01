import React from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

export function BulletRow({ children, style }: { children: string; style: StyleProp<TextStyle> }) {
  return (
    <View style={styles.row}>
      <Text style={[style, styles.bullet]}>•</Text>
      <Text style={[style, styles.text]}>{children}</Text>
    </View>
  );
}

/** Lesson text. Lines written as "• item" become real bullets, so wrapped lines stay indented. */
export function LessonText({ children, style }: { children: string; style: StyleProp<TextStyle> }) {
  if (!/^\s*•/m.test(children)) return <Text style={style}>{children}</Text>;
  return (
    <View>
      {children.split("\n").filter((line) => line.trim()).map((line, index) => {
        const item = line.match(/^\s*•\s*(.*)$/);
        return item ? <BulletRow key={index} style={style}>{item[1]}</BulletRow> : <Text key={index} style={style}>{line}</Text>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10, paddingVertical: 2 },
  bullet: { marginVertical: 0, color: "#94A3B8" },
  text: { flex: 1, marginVertical: 0 },
});
