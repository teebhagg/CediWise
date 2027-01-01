import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { GLOSSARY } from "@/constants/glossary";
import { radius, smoothCorners } from "@/constants/radius";
import { useAuth } from "@/hooks/useAuth";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { useMoneyProjectsStore } from "@/stores/moneyProjectsStore";
import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import { BookMarked, ShieldAlert, Target, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { TourZone } from "react-native-lumen";

/** The ways into learning besides the modules: one tall tile for money projects, with the game and glossary beside it. */
export function LearnShortcuts() {
  const { paths } = useLearningPaths();
  const { user } = useAuth();
  const project = useMoneyProjectsStore((store) => store.project);
  useEffect(() => { void useMoneyProjectsStore.getState().init(user?.id ?? null); }, [user?.id]);
  const started = paths.find((item) => item.started && !item.finished)?.path;
  return (
    <View style={styles.grid}>
      <View style={styles.column}>
        <Tile
          href={project ? "/literacy/project/rent-advance" : "/literacy/paths"}
          Icon={Target}
          title="Money projects"
          detail={
            project ? "Continue: Rent advance"
              : started ? `Continue: ${started.title}`
                : "Save for rent, check your payslip, claim tax relief"
          }
          filled
        />
      </View>
      <View style={styles.column}>
        <Tile href="/literacy/real-or-scam" Icon={ShieldAlert} title="Real or Scam?" detail="Spot the fake message" />
        <TourZone
          stepKey="literacy-glossary"
          name="Glossary Shortcuts"
          description={`${GLOSSARY.length} Ghana-specific terms, A to Z. Tap to browse the financial glossary.`}
          shape="rounded-rect"
          borderRadius={radius.card}
          style={styles.fill}
        >
          <Tile href="/literacy/glossary" Icon={BookMarked} title="Glossary" detail={`${GLOSSARY.length} money terms`} />
        </TourZone>
      </View>
    </View>
  );
}

function Tile({ href, Icon, title, detail, filled = false }: {
  href: Href;
  Icon: LucideIcon;
  title: string;
  detail: string;
  /** The solid green tile. Only one, so it leads. */
  filled?: boolean;
}) {
  const content = (
    <>
      <Icon size={filled ? 36 : 24} color={filled ? "#000000" : "#34D399"} strokeWidth={filled ? 1.75 : 2} />
      <View>
        <Text style={[filled ? styles.titleLarge : styles.title, filled && styles.onGreen]}>{title}</Text>
        <Text style={[styles.detail, filled && styles.onGreen]}>{detail}</Text>
      </View>
    </>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        router.push(href);
      }}
      style={({ pressed }) => [styles.fill, pressed && styles.pressed]}
    >
      {filled ? (
        <View style={[styles.tile, styles.green]}>{content}</View>
      ) : (
        <Card padding="none" style={styles.tile}>{content}</Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 12, width: "100%" },
  column: { flex: 1, gap: 12 },
  fill: { flexGrow: 1 },
  pressed: { opacity: 0.85 },
  // Text sits at the bottom of every tile, so the two short tiles and the tall one share a baseline.
  tile: { flexGrow: 1, minHeight: 128, padding: 18, gap: 16, justifyContent: "space-between" },
  green: { backgroundColor: "#10B981", borderRadius: radius.card, ...smoothCorners },
  title: { fontSize: 16, lineHeight: 21, fontFamily: "Figtree-Bold", color: "#F1F5F9" },
  titleLarge: { fontSize: 22, lineHeight: 27, fontFamily: "Figtree-Bold" },
  detail: { fontSize: 14, lineHeight: 19, fontFamily: "Figtree-Regular", color: "#CBD5E1", marginTop: 3 },
  onGreen: { color: "#000000" },
});
