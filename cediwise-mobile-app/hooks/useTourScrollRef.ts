import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import type { ScrollView } from "react-native";
import { useTour } from "react-native-lumen";

/**
 * The tour library holds one scroll ref, but tab screens stay mounted together.
 * Each screen keeps its own ref and hands it to the tour while focused.
 */
export function useTourScrollRef() {
  const { scrollViewRef } = useTour();
  // Typed as a ref object, but Reanimated's animated ref is assigned by calling it.
  const assign = scrollViewRef as unknown as (node: ScrollView) => void;
  const nodeRef = useRef<ScrollView | null>(null);
  const focusedRef = useRef(false);

  const setScrollRef = useCallback(
    (node: ScrollView | null) => {
      nodeRef.current = node;
      if (node && focusedRef.current) assign(node);
    },
    [assign],
  );

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (nodeRef.current) assign(nodeRef.current);
      return () => {
        focusedRef.current = false;
      };
    }, [assign]),
  );

  return { scrollRef: nodeRef, setScrollRef };
}
