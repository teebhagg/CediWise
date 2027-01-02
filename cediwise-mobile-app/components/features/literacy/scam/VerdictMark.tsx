import { Canvas, Circle, Group, Path } from "@shopify/react-native-skia";
import { useEffect } from "react";
import { useDerivedValue, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";

import { c, easeOut } from "./theme";

const SIZE = 64;
const MID = SIZE / 2;

// Drawn on a 64 x 64 grid, so any SVG path at that size can be pasted in.
const SHIELD = "M32 9 L51 16 V31 C51 43 43 51 32 56 C21 51 13 43 13 31 V16 Z";
const TICK = "M23 32 L29.5 38.5 L42 25";
const TRIANGLE = "M32 11 L56 52 H8 Z";
const BANG = "M32 26 V38 M32 45 V45.5";

/** The shield draws itself for a right answer; a warning triangle shakes for a wrong one. */
export function VerdictMark({ correct }: { correct: boolean }) {
  const reduceMotion = useReducedMotion();
  const outline = useSharedValue(reduceMotion ? 1 : 0);
  const symbol = useSharedValue(reduceMotion ? 1 : 0);
  const ripple = useSharedValue(reduceMotion ? 1 : 0);
  const shake = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    outline.value = withTiming(1, { duration: 360, easing: easeOut });
    symbol.value = withDelay(280, withTiming(1, { duration: 220, easing: easeOut }));
    if (correct) {
      ripple.value = withDelay(380, withTiming(1, { duration: 520, easing: easeOut }));
    } else {
      const to = (x: number) => withTiming(x, { duration: 55 });
      shake.value = withDelay(400, withSequence(to(-5), to(5), to(-3), to(3), to(0)));
    }
  }, [correct, reduceMotion, outline, symbol, ripple, shake]);

  const shift = useDerivedValue(() => [{ translateX: shake.value }]);
  const rippleRadius = useDerivedValue(() => 18 + ripple.value * 13);
  // Hidden until the ripple starts, or it shows as a ring behind the drawing shield.
  const rippleOpacity = useDerivedValue(() => (ripple.value === 0 ? 0 : (1 - ripple.value) * 0.8));
  const tint = correct ? c.accent : c.danger;
  const stroke = { style: "stroke", strokeWidth: 3.5, strokeCap: "round", strokeJoin: "round", color: tint } as const;

  return (
    <Canvas style={{ width: SIZE, height: SIZE }}>
      {correct ? <Circle cx={MID} cy={MID} r={rippleRadius} opacity={rippleOpacity} style="stroke" strokeWidth={2} color={tint} /> : null}
      <Group transform={shift}>
        <Path path={correct ? SHIELD : TRIANGLE} end={outline} {...stroke} />
        <Path path={correct ? TICK : BANG} end={symbol} {...stroke} />
      </Group>
    </Canvas>
  );
}
