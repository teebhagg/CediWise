import { authTokens } from "@/constants/authTokens";
import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue, type SharedValue } from "react-native-reanimated";

type Props = {
  /** Canvas edge length in points. */
  size: number;
  /** Glow opacity, static or animated (0-1). */
  opacity?: SharedValue<number> | number;
  /** Optional 0-1 progress for a single hairline ring that expands and fades. */
  ring?: SharedValue<number>;
};

/**
 * Soft emerald radial glow drawn with Skia, used behind the CediWise mark on the
 * launch overlay and the login header. Purely decorative: hidden from assistive tech
 * and renders nothing if the Skia native module is unavailable.
 */
export function BrandGlow({ size, opacity = 1, ring }: Props) {
  const Skia = useMemo(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- same runtime probe as SkiaGlassView
      const { Canvas, Circle, Group, RadialGradient, vec } = require("@shopify/react-native-skia");
      return { Canvas, Circle, Group, RadialGradient, vec };
    } catch {
      return null;
    }
  }, []);

  const half = size / 2;
  const ringRadius = useDerivedValue(() => half * (0.45 + 0.4 * (ring?.value ?? 0)));
  const ringOpacity = useDerivedValue(() => 0.35 * (1 - (ring?.value ?? 1)));

  if (!Skia) return null;
  const { Canvas, Circle, Group, RadialGradient, vec } = Skia;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.wrap, { width: size, height: size, marginLeft: -half, marginTop: -half }]}
    >
      <Canvas style={{ width: size, height: size }}>
        <Group opacity={opacity}>
          <Circle cx={half} cy={half} r={half}>
            <RadialGradient
              c={vec(half, half)}
              r={half}
              colors={[authTokens.brandGlow, authTokens.brandGlowEdge]}
            />
          </Circle>
        </Group>
        {ring ? (
          <Circle
            cx={half}
            cy={half}
            r={ringRadius}
            style="stroke"
            strokeWidth={1}
            color={authTokens.brand}
            opacity={ringOpacity}
          />
        ) : null}
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: "50%", top: "50%" },
});
