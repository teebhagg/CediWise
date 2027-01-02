import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { Pressable } from "@/components/PlatformPressable";
import { getStepTitle, PATH_GROUPS } from "@/constants/learningPaths";
import { radius, smoothCorners } from "@/constants/radius";
import { useAuth } from "@/hooks/useAuth";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { useMoneyProjectsStore } from "@/stores/moneyProjectsStore";
import { longDate } from "@/utils/moneyProjects/format";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronRight, HandCoins, House, Landmark, Percent, ReceiptText, ShieldCheck, Siren, TrendingUp } from "lucide-react-native";
import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ICONS = {
  receipt: ReceiptText, shield: ShieldCheck, percent: Percent, landmark: Landmark, trending: TrendingUp, "hand-coins": HandCoins, siren: Siren,
};

export default function LearningPathsScreen() {
  const insets = useSafeAreaInsets();
  const { paths } = useLearningPaths();
  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Money projects" leading={<BackButton />} centered />
      <ScrollView
        contentContainerStyle={{
          paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
          paddingBottom: insets.bottom + 32,
          paddingHorizontal: 20,
          gap: 12,
        }}
      >
        <RentProjectCard />
        <Text style={[styles.intro, { marginTop: 12 }]}>
          Get one real thing done. Every rule shows where it came from.
        </Text>
        {PATH_GROUPS.map((group) => (
          <View key={group.id} style={{ gap: 12 }}>
            <Text accessibilityRole="header" style={styles.heading}>{group.title}</Text>
            {paths.filter(({ path }) => path.group === group.id).map((item) => <PathCard key={item.path.id} {...item} />)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function RentProjectCard() {
  const { user } = useAuth();
  const { project, ready } = useMoneyProjectsStore();
  useEffect(() => { void useMoneyProjectsStore.getState().init(user?.id ?? null); }, [user?.id]);
  const status = project
    ? `Under way, due ${longDate(project.dueDate)}`
    : ready ? "Start with your rent and when it’s due" : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Save for my rent advance. ${status ?? ""}`}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        router.push("/literacy/project/rent-advance");
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <View style={styles.project}>
        <House size={36} color="#000000" strokeWidth={1.75} />
        <View>
          <Text style={styles.projectTitle}>Save for my rent advance</Text>
          <Text style={styles.projectText}>See what to put aside each month, add it to your budget and check in after payday.</Text>
          {status ? <Text style={[styles.projectText, styles.projectStatus]}>{status}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

function PathCard({ path, outcome, started, finished, next }: ReturnType<typeof useLearningPaths>["paths"][number]) {
  const Icon = ICONS[path.icon];
  const status = outcome ? outcome.title : started && next ? `Next: ${getStepTitle(path, next)}` : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${path.title}. ${path.description}${status ? ` ${status}.` : ""}`}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        router.push(`/literacy/path/${path.id}`);
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <Card className="flex-row items-center gap-4">
        <View className="w-12 h-12 rounded-full bg-emerald-500/20 items-center justify-center">
          <Icon size={24} color="#10B981" />
        </View>
        <View className="flex-1">
          <Text style={styles.title}>{path.title}</Text>
          <Text style={styles.description}>{path.description}</Text>
          {status ? <Text style={[styles.status, finished && styles.statusDone]}>{status}</Text> : null}
        </View>
        <ChevronRight size={20} color="#94A3B8" />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 24, fontFamily: "Figtree-Regular", color: "#CBD5E1", marginBottom: 8 },
  heading: { fontSize: 22, lineHeight: 28, fontFamily: "Figtree-Bold", color: "#F1F5F9", marginTop: 16 },
  project: { backgroundColor: "#10B981", borderRadius: radius.card, ...smoothCorners, padding: 20, gap: 28 },
  projectTitle: { fontSize: 22, lineHeight: 27, fontFamily: "Figtree-Bold", color: "#000000" },
  projectText: { fontSize: 15, lineHeight: 21, fontFamily: "Figtree-Regular", color: "#000000", marginTop: 4 },
  projectStatus: { fontFamily: "Figtree-Bold", marginTop: 12 },
  title: { fontSize: 17, lineHeight: 23, fontFamily: "Figtree-Bold", color: "#F1F5F9" },
  description: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Regular", color: "#CBD5E1", marginTop: 2 },
  status: { fontSize: 13, lineHeight: 18, fontFamily: "Figtree-Medium", color: "#94A3B8", marginTop: 8 },
  statusDone: { color: "#34D399" },
});
