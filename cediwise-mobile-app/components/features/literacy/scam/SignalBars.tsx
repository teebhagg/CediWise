import { View } from "react-native";

import { c } from "./theme";

/** Mastery of a level, drawn as phone signal strength: one bar per threshold reached. */
export function SignalBars({ count, size = 14 }: { count: number; size?: number }) {
  return (
    <View
      accessible
      accessibilityLabel={`${count} of 3 bars`}
      style={{ flexDirection: "row", alignItems: "flex-end", gap: size * 0.2 }}>
      {[1, 2, 3].map((n) => (
        <View
          key={n}
          style={{
            width: size * 0.32,
            height: size * (0.3 + n * 0.233),
            borderRadius: size,
            backgroundColor: n <= count ? c.accent : "rgba(255,255,255,0.14)",
          }}
        />
      ))}
    </View>
  );
}
