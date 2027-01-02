import { getTourCardWidth, tourTokens } from "@/constants/tourTokens";
import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import type { CardProps } from "react-native-lumen";
import { Card } from "@/components/Card";
import { Kwadwo } from "@/components/mascot/Kwadwo";

const MAX_FONT_SCALE = 1.4;

type CediTourCardProps = CardProps & {
  nextLabel?: string;
};

export function CediTourCard({
  step,
  next,
  prev,
  stop,
  isFirst,
  isLast,
  required,
  completed = true,
  nextLabel,
}: CediTourCardProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isNextDisabled = completed === false;
  const resolvedNextLabel = nextLabel ?? (isLast ? "Finish" : "Next");

  return (
    <Card
      style={[styles.container, { width: getTourCardWidth(windowWidth) }]}
      accessibilityRole="summary"
      accessibilityLabel={step.name ?? "Tour step"}>
      {/* Long text scrolls so the buttons never leave the screen. */}
      <ScrollView style={{ maxHeight: windowHeight * 0.35 }} bounces={false}>
        <View style={styles.header}>
          <Kwadwo mood={isLast ? "happy" : "idle"} size={52} />
          {step.name ? (
            <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {step.name}
            </Text>
          ) : null}
        </View>
        <Text style={styles.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {step.description}
        </Text>
      </ScrollView>
      <View style={styles.buttons}>
        {!isFirst ? (
          <Pressable
            onPress={prev}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back"
            accessibilityHint="Go to previous step">
            <Text style={styles.buttonText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Back</Text>
          </Pressable>
        ) : (
          <View style={styles.backButton} />
        )}
        {!required && (
          <Pressable
            onPress={stop}
            style={({ pressed }) => [styles.skipButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Skip"
            accessibilityHint="Skip the tour">
            <Text style={styles.skipButtonText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Skip</Text>
          </Pressable>
        )}
        <Pressable
          onPress={next}
          disabled={isNextDisabled}
          style={({ pressed }) => [
            styles.nextButton,
            isNextDisabled && styles.nextButtonDisabled,
            pressed && !isNextDisabled && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: isNextDisabled }}
          accessibilityLabel={resolvedNextLabel}
          accessibilityHint={resolvedNextLabel === "Go" ? "Go to the next screen" : isLast ? "Finish the tour" : "Go to next step"}>
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={[
              styles.nextButtonText,
              isNextDisabled && styles.nextButtonTextDisabled,
            ]}>
            {resolvedNextLabel}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: tourTokens.card.background,
    borderColor: tourTokens.card.border,
    borderWidth: 1,
    borderRadius: tourTokens.card.borderRadius,
    padding: tourTokens.card.padding,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
    // Lines his body up with the text; his drawing has a clear margin around it.
    marginLeft: -6,
  },
  title: {
    flex: 1,
    color: tourTokens.title.color,
    fontFamily: "Figtree-Medium",
    fontSize: 18,
  },
  body: {
    color: tourTokens.body.color,
    fontFamily: "Figtree-Regular",
    fontSize: 15,
    marginBottom: 16,
  },
  buttons: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    gap: 12,
  },
  backButton: {
    minHeight: tourTokens.buttons.minHeight,
    minWidth: tourTokens.buttons.minWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  skipButton: {
    minHeight: tourTokens.buttons.minHeight,
    minWidth: tourTokens.buttons.minWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  skipButtonText: {
    color: tourTokens.buttons.skipText,
    fontFamily: "Figtree-Medium",
    fontSize: 15,
  },
  nextButton: {
    backgroundColor: tourTokens.buttons.nextBackground,
    borderRadius: tourTokens.buttons.nextRadius,
    minWidth: tourTokens.buttons.minWidth,
    minHeight: tourTokens.buttons.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  nextButtonDisabled: {
    backgroundColor: tourTokens.buttons.nextBackgroundDisabled,
  },
  nextButtonText: {
    color: tourTokens.buttons.nextText,
    fontFamily: "Figtree-SemiBold",
    fontSize: 15,
  },
  nextButtonTextDisabled: {
    color: tourTokens.buttons.nextTextDisabled,
  },
  buttonText: {
    color: tourTokens.buttons.backText,
    fontFamily: "Figtree-Medium",
    fontSize: 15,
  },
  pressed: {
    opacity: 0.8,
  },
});
