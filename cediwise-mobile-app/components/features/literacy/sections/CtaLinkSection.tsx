import type { LessonSection } from "@/types/literacy";
import { useAppToast } from "@/hooks/useAppToast";
import { getCtaCopy, resolveCtaRoute } from "@/utils/literacyCtaRoutes";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Calculator, ChevronRight, ExternalLink, Globe, PiggyBank, TrendingUp, Wallet } from "lucide-react-native";
import React, { useCallback } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";

type CtaSection = Extract<LessonSection, { type: "cta_link" }>;

type CtaLinkSectionProps = {
  section: CtaSection;
};

function CtaIcon({ destination, isWeb }: { destination: string; isWeb: boolean }) {
  const icon = { size: 22, color: "#34D399" };
  if (isWeb) return <Globe {...icon} />;
  if (destination.includes("budget")) return <Wallet {...icon} />;
  if (destination.includes("savings") || destination.includes("retirement")) return <PiggyBank {...icon} />;
  if (destination.includes("tbill") || destination.includes("invest")) return <TrendingUp {...icon} />;
  return <Calculator {...icon} />;
}

export function CtaLinkSection({ section }: CtaLinkSectionProps) {
  const { showError } = useAppToast();
  const { label, description } = getCtaCopy(section);
  const route = resolveCtaRoute(section.destination);
  const isWeb = Boolean(route?.startsWith("http"));
  const Arrow = isWeb ? ExternalLink : ChevronRight;

  const handlePress = useCallback(() => {
    if (!route) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isWeb) {
      Linking.openURL(route).catch(() => showError("Couldn’t open the page", "Check your connection and try again."));
      return;
    }
    router.push(route as Parameters<typeof router.push>[0]);
  }, [isWeb, route, showError]);

  if (!route) return null;

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole={isWeb ? "link" : "button"}
      accessibilityLabel={label}
      accessibilityHint={isWeb ? `${description ?? ""} Opens in your browser.`.trim() : description}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      <Card tone="accent" className="flex-row items-center gap-4">
        <CtaIcon destination={section.destination} isWeb={isWeb} />
        <View style={styles.textWrap}>
          <Text style={styles.label}>{label}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}
        </View>
        <Arrow size={20} color="#94A3B8" />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: 10 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  textWrap: { flex: 1, gap: 2 },
  label: { color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 22 },
  description: { color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
});
