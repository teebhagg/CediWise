import { useMemo } from "react";
import { useWindowDimensions } from "react-native";
import Svg, { Polyline } from "react-native-svg";

import type { VaultSparklinePoint } from "@/types/budget";

type VaultSparklineProps = {
  points: VaultSparklinePoint[];
  width: number;
  height: number;
  strokeColor?: string;
};

export function VaultSparkline({
  points,
  width: maxWidth,
  height,
  strokeColor = "rgba(34, 197, 94, 0.9)",
}: VaultSparklineProps) {
  const { width: windowWidth } = useWindowDimensions();
  // Screen and card padding take 80pt; keep the line inside narrow phones.
  const width = Math.min(maxWidth, windowWidth - 80);
  const d = useMemo(() => {
    if (points.length === 0) return null;
    const values = points.map((p) => p.cumulativeTotal);
    const minV = Math.min(...values);
    const maxV = Math.max(...values);
    const range = maxV - minV || 1;
    const pad = 4;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;
    const yAt = (cumulative: number) =>
      pad + innerH - ((cumulative - minV) / range) * innerH;

    if (points.length === 1) {
      const y = yAt(points[0].cumulativeTotal);
      return `${pad},${y} ${pad + innerW},${y}`;
    }

    return points
      .map((p, i) => {
        const x = pad + (i / (points.length - 1)) * innerW;
        const y = yAt(p.cumulativeTotal);
        return `${x},${y}`;
      })
      .join(" ");
  }, [points, width, height]);

  // No deposits yet: an empty placeholder read as a broken, oversized box.
  if (!d) return null;

  return (
    <Svg width={width} height={height}>
      <Polyline
        points={d}
        fill="none"
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
