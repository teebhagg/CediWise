import { useEffect, useState } from "react";
import { Dimensions, Keyboard, LayoutAnimation, Platform } from "react-native";

/**
 * How much of the bottom of the window the iOS keyboard (including any
 * accessory bar) covers. Measured against the window, so it stays right inside
 * a page sheet, where `KeyboardAvoidingView` misjudges its own position.
 */
export function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(() => {
    const metrics = Platform.OS === "ios" ? Keyboard.metrics?.() : undefined;
    return metrics
      ? Math.max(0, Dimensions.get("window").height - metrics.screenY)
      : 0;
  });

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const subscription = Keyboard.addListener(
      "keyboardWillChangeFrame",
      (event) => {
        LayoutAnimation.configureNext({
          duration: event.duration || 250,
          update: { type: LayoutAnimation.Types.keyboard },
        });
        setOverlap(
          Math.max(
            0,
            Dimensions.get("window").height - event.endCoordinates.screenY,
          ),
        );
      },
    );
    return () => subscription.remove();
  }, []);

  return overlap;
}
