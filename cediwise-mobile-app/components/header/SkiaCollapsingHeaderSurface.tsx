import {
  Canvas,
  LinearGradient,
  Path,
  Skia,
  usePathInterpolation,
  vec,
} from "@shopify/react-native-skia";
import { useDerivedValue, type SharedValue } from "react-native-reanimated";
import { useMemo } from "react";
import { StyleSheet } from "react-native";

type SkiaCollapsingHeaderSurfaceProps = {
  width: number;
  expandedHeight: number;
  collapsedHeight: number;
  surfaceColor: string;
  collapseProgress: SharedValue<number>;
};

function createHeaderPath(width: number, height: number) {
  const radius = Math.min(24, height * 0.3, width * 0.08);
  const controlOffset = radius * 0.45;

  return Skia.Path.Make()
    .moveTo(0, 0)
    .lineTo(width, 0)
    .lineTo(width, height - radius)
    .cubicTo(
      width,
      height - controlOffset,
      width - controlOffset,
      height,
      width - radius,
      height,
    )
    .lineTo(radius, height)
    .cubicTo(controlOffset, height, 0, height - controlOffset, 0, height - radius)
    .close();
}

/** Skia draws the surface whose lower edge tracks the scroll-driven collapse. */
export function SkiaCollapsingHeaderSurface({
  width,
  expandedHeight,
  collapsedHeight,
  surfaceColor,
  collapseProgress,
}: SkiaCollapsingHeaderSurfaceProps) {
  const expandedPath = useMemo(
    () => createHeaderPath(width, expandedHeight),
    [expandedHeight, width],
  );
  const collapsedPath = useMemo(
    () => createHeaderPath(width, collapsedHeight),
    [collapsedHeight, width],
  );
  const inputRange = useMemo(() => [0, 1], []);
  const outputRange = useMemo(
    () => [expandedPath, collapsedPath],
    [collapsedPath, expandedPath],
  );
  const headerPath = usePathInterpolation(
    collapseProgress,
    inputRange,
    outputRange,
  );
  const gradientEnd = useDerivedValue(
    () => ({
      x: 0,
      y:
        expandedHeight +
        (collapsedHeight - expandedHeight) * collapseProgress.value,
    }),
    [collapsedHeight, collapseProgress, expandedHeight],
  );
  const washColors = useMemo(() => {
    const alphas = [1, 0.957, 0.844, 0.684, 0.5, 0.316, 0.156, 0.043, 0];
    return alphas.map((alpha) =>
      `${surfaceColor}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, "0")}`,
    );
  }, [surfaceColor]);
  const washPositions = useMemo(
    () => [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
    [],
  );

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.canvas, { width, height: expandedHeight }]}
    >
      <Path path={headerPath}>
        <LinearGradient
          start={vec(0, 0)}
          end={gradientEnd}
          colors={washColors}
          positions={washPositions}
        />
      </Path>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  canvas: { position: "absolute", top: 0, left: 0 },
});
