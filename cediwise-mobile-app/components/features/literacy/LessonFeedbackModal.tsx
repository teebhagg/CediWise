import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { reportError } from "@/utils/telemetry";
import { supabase } from "@/utils/supabase";
import * as Haptics from "expo-haptics";
import { CircleCheck, CircleHelp, CircleX, Lightbulb, MessageCircle, Star } from "lucide-react-native";
import React, { useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { AppTextField } from "@/components/AppTextField";

type FeedbackType = "helpful" | "unclear" | "incorrect" | "suggestion" | "other";

const FEEDBACK_TYPES: { type: FeedbackType; label: string; icon: typeof Star; color: string }[] = [
  { type: "helpful", label: "Helpful", icon: CircleCheck, color: "#34D399" },
  { type: "unclear", label: "Unclear", icon: CircleHelp, color: "#60A5FA" },
  { type: "incorrect", label: "Incorrect", icon: CircleX, color: "#F87171" },
  { type: "suggestion", label: "Suggestion", icon: Lightbulb, color: "#FBBF24" },
  { type: "other", label: "Other", icon: MessageCircle, color: "#94A3B8" },
];

/** What each number of stars means. */
const RATINGS = [
  "Not helpful",
  "Needs work",
  "Okay",
  "Good",
  "Very helpful",
];

type LessonFeedbackModalProps = {
  lessonId: string;
  lessonTitle: string;
  visible: boolean;
  onClose: () => void;
};

export function LessonFeedbackModal({
  lessonId,
  lessonTitle,
  visible,
  onClose,
}: LessonFeedbackModalProps) {
  const { user } = useAuth();
  const { showSuccess } = useAppToast();
  const [rating, setRating] = useState<number | null>(null);
  const [feedbackType, setFeedbackType] = useState<FeedbackType | null>(null);
  const [comment, setComment] = useState("");
  const scrollRef = useRef<ScrollView>(null);
  const commentFocused = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!rating || !feedbackType) return;
    if (!user?.id || !supabase) {
      setSubmitError("Please sign in to send feedback.");
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const { error } = await supabase.from("lesson_feedback").insert({
        user_id: user.id,
        lesson_id: lessonId,
        rating,
        feedback_type: feedbackType,
        comment: comment.trim() || null,
      });

      if (error) {
        reportError(error, {
          feature: "literacy",
          operation: "lesson_feedback_insert",
          extra: { lessonId, code: error.code },
        });
        setSubmitError("We couldn't send your feedback. Check your connection and try again.");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRating(null);
      setFeedbackType(null);
      setComment("");
      onClose();
      showSuccess("Thanks!", "Your feedback helps us improve this lesson.");
    } catch (error) {
      reportError(error, {
        feature: "literacy",
        operation: "lesson_feedback_insert",
        extra: { lessonId },
      });
      setSubmitError("We couldn't send your feedback. Check your connection and try again.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const rated = rating ? RATINGS[rating - 1] : null;

  return (
    <CustomBottomSheet
      title="Lesson feedback"
      description={lessonTitle}
      isOpen={visible}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      initialDetent="large"
      scrollable={false}
      iosFormSheet
    >
      <View style={styles.sheet}>
        <ScrollView
          ref={scrollRef}
          // The keyboard shrinks this area; bring the comment box, which is last, back into view.
          onLayout={() => {
            if (commentFocused.current) scrollRef.current?.scrollToEnd({ animated: true });
          }}
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.rating}>
            <Text style={styles.question}>How helpful was this lesson?</Text>
            <View style={styles.stars}>
              {RATINGS.map((label, index) => {
                const star = index + 1;
                const active = rating != null && star <= rating;
                return (
                  <Pressable
                    key={star}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setRating(star);
                    }}
                    disabled={isSubmitting}
                    accessibilityRole="button"
                    accessibilityLabel={`${star} star${star === 1 ? "" : "s"}, ${label}`}
                    accessibilityState={{ selected: rating === star }}
                    style={styles.star}
                  >
                    <Star
                      size={40}
                      color={active ? "#FBBF24" : "#475569"}
                      fill={active ? "#FBBF24" : "transparent"}
                      strokeWidth={active ? 0 : 1.6}
                    />
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.caption, rated && styles.captionRated]} accessibilityLiveRegion="polite">
              {rated ?? "Tap a star to rate"}
            </Text>
          </View>

          <Text style={styles.label}>What is your feedback about?</Text>
          <View style={styles.chips}>
            {FEEDBACK_TYPES.map(({ type, label, icon: Icon, color }) => {
              const selected = feedbackType === type;
              return (
                <Pressable
                  key={type}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setFeedbackType(type);
                  }}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Icon size={18} color={color} />
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          <AppTextField
            label="Anything to add? (optional)"
            placeholder="What would make this lesson better?"
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            value={comment}
            onChangeText={setComment}
            onFocus={() => {
              commentFocused.current = true;
            }}
            onBlur={() => {
              commentFocused.current = false;
            }}
            editable={!isSubmitting}
            inputClassName="min-h-[110px] text-base py-3 px-4"
            returnKeyType="default"
          />
        </ScrollView>

        <View style={styles.footer}>
          {submitError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {submitError}
            </Text>
          ) : null}
          <PrimaryButton
            onPress={handleSubmit}
            loading={isSubmitting}
            disabled={!rating || !feedbackType}
            className="w-full"
            accessibilityLabel={isSubmitting ? "Sending feedback" : "Send feedback"}
            accessibilityHint="Sends your rating and comments to CediWise"
          >
            Send feedback
          </PrimaryButton>
        </View>
      </View>
    </CustomBottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 24, paddingBottom: 24 },
  rating: { alignItems: "center", paddingTop: 8, paddingBottom: 28 },
  question: { color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 18, textAlign: "center" },
  stars: { flexDirection: "row", marginTop: 14 },
  star: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  caption: { marginTop: 6, color: "#94A3B8", fontFamily: "Figtree-Medium", fontSize: 14 },
  captionRated: { color: "#FBBF24" },
  label: { marginBottom: 12, color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 28 },
  chip: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  chipSelected: { borderColor: "rgba(16,185,129,0.5)", backgroundColor: "rgba(16,185,129,0.2)" },
  chipText: { color: "#CBD5E1", fontFamily: "Figtree-Medium", fontSize: 14 },
  chipTextSelected: { color: "#6EE7B7" },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.2)",
  },
  error: { marginBottom: 10, color: "#FCA5A5", fontFamily: "Figtree-Medium", fontSize: 14, textAlign: "center" },
});
