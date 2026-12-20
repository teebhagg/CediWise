import { TriangleAlert } from "lucide-react-native";
import * as React from "react";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/PlatformPressable";

type Action = { label: string; onPress: () => void };

/** The full-screen fallback both error boundaries show: what happened, then what to do. */
export function ErrorScreen({ title, message, actions, detail }: {
  title: string;
  message: string;
  /** The first action is the main one. */
  actions: Action[];
  /** Developer-only stack trace. */
  detail?: string;
}) {
  return (
    <View style={styles.container}>
      <View style={styles.icon}>
        <TriangleAlert size={28} color="#FBBF24" />
      </View>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {__DEV__ && detail ? (
        <Text style={styles.detail} selectable numberOfLines={8}>{detail}</Text>
      ) : null}
      <View style={styles.actions}>
        {actions.map((action, index) => (
          <Pressable
            key={action.label}
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={({ pressed }) => [
              styles.button,
              index === 0 ? styles.primary : styles.secondary,
              pressed && styles.pressed,
            ]}
          >
            <Text style={index === 0 ? styles.primaryText : styles.secondaryText}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000", justifyContent: "center", alignItems: "center", padding: 24 },
  icon: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(251,191,36,0.12)",
    alignItems: "center", justifyContent: "center", marginBottom: 20,
  },
  title: { color: "#F3F4F6", fontSize: 20, fontWeight: "700", marginBottom: 8, textAlign: "center" },
  message: { color: "#CBD5E1", fontSize: 15, lineHeight: 22, textAlign: "center", maxWidth: 320 },
  detail: { color: "#6B7280", fontSize: 11, marginTop: 16, textAlign: "left" },
  actions: { alignSelf: "stretch", alignItems: "center", marginTop: 28, gap: 12 },
  button: { minHeight: 48, width: "100%", maxWidth: 320, borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: "#10b981" },
  secondary: { borderWidth: 1, borderColor: "#334155" },
  primaryText: { color: "#020617", fontSize: 16, fontWeight: "600" },
  secondaryText: { color: "#E5E7EB", fontSize: 15, fontWeight: "500" },
  pressed: { opacity: 0.8 },
});
