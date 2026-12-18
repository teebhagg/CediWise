import { getBundledContentUpdatedAt } from "@/hooks/useLessons";
import { LESSON_DEFS } from "@/constants/lessons";
import { Text, View } from "react-native";

export function BundledContentFreshness() {
  const updatedAt = getBundledContentUpdatedAt();
  const recordedReviews = LESSON_DEFS.filter((lesson) => lesson.verified_by && lesson.last_verified_at).length;
  const formattedDate = updatedAt
    ? new Date(`${updatedAt}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : "Unknown";

  return (
    <View accessibilityLabel={`Bundled lesson content last updated ${formattedDate}. ${recordedReviews} of ${LESSON_DEFS.length} lessons have recorded reviewer details and verification dates.`}>
      <Text className="text-slate-400 text-xs">Offline lesson content updated {formattedDate}</Text>
      <Text className="text-slate-500 text-xs">Reviewer and verification dates recorded for {recordedReviews} of {LESSON_DEFS.length} lessons</Text>
    </View>
  );
}
