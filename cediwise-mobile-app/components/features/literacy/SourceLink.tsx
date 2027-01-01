import { Pressable } from "@/components/PlatformPressable";
import { useAppToast } from "@/hooks/useAppToast";
import type { ContentSource } from "@/types/literacy";
import { getSourceUrl } from "@/utils/literacyWebLinks";
import { ExternalLink } from "lucide-react-native";
import { Linking, StyleSheet, Text } from "react-native";

/** Where a fact came from. It is only a link when there is a page to open. */
export function SourceLink({ source }: { source?: ContentSource }) {
  const { showError } = useAppToast();
  if (!source) return null;

  const url = getSourceUrl(source);
  if (!url) return <Text style={[styles.text, styles.plain]}>Source: {source.label}</Text>;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Source: ${source.label}`}
      accessibilityHint="Opens in your browser"
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => {
        Linking.openURL(url).catch(() => showError("Couldn’t open the page", "Check your connection and try again."));
      }}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Text style={[styles.text, styles.linkText]}>Source: {source.label}</Text>
      <ExternalLink size={14} color="#94A3B8" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, minHeight: 32, marginTop: 4 },
  pressed: { opacity: 0.7 },
  text: { flexShrink: 1, color: "#94A3B8", fontFamily: "Figtree-Regular", fontSize: 14, lineHeight: 20 },
  linkText: { textDecorationLine: "underline" },
  plain: { marginTop: 8 },
});
