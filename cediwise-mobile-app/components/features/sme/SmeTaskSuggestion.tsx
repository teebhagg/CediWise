import { SmeSuggestionCard } from "@/components/features/sme/SmeSuggestionCard";
import { useSmeTaskSuggestion, type TaskSuggestionOptions } from "@/hooks/useSmeTaskSuggestion";
import { suggestionRouteParams } from "@/utils/smeSuggestionPrefill";
import { useRouter } from "expo-router";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

export type SmeTaskSuggestionProps = TaskSuggestionOptions;

/**
 * The screen's one suggestion. It animates in, out, and between patterns as the
 * ledger or the screen state changes. Renders nothing when there is no pattern.
 */
export function SmeTaskSuggestion(props: SmeTaskSuggestionProps) {
  const router = useRouter();
  const { pattern, dismiss } = useSmeTaskSuggestion(props);
  return (
    <Animated.View layout={LinearTransition.duration(260)}>
      {pattern ? (
        <Animated.View
          key={pattern.key}
          entering={FadeIn.duration(300)}
          exiting={FadeOut.duration(180)}
        >
          <SmeSuggestionCard
            pattern={pattern}
            onAdd={(p) => router.push({ pathname: "/(sme)/batch-transaction", params: suggestionRouteParams(p) })}
            onDismiss={dismiss}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
