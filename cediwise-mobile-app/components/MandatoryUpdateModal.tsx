import { Button } from '@/components/PlatformButton';
import { Dialog, ScrollShadow } from "heroui-native";
import { AlertTriangle } from "lucide-react-native";
import { ScrollView, StyleSheet, Text, View, Platform } from "react-native";
import { GlassView } from "./GlassView";
import { LinearGradient } from "expo-linear-gradient";
import { Card } from "@/components/Card";

type MandatoryUpdateModalProps = {
  visible: boolean;
  checking: boolean;
  onUpdatePress: () => Promise<void>;
  onCheckAgain: () => Promise<void>;
  releaseNotes?: string | null;
  version?: string | null;
  storeOpenError?: string | null;
};

function getReleaseEntries(notes: string) {
  const entries = notes
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^#{1,6}\s*/, '')
        .replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, ''),
    )
    .filter((line) => line.length > 0 && !/^what['’]?s new$/i.test(line));

  return entries;
}

export function MandatoryUpdateModal({
  visible,
  checking,
  onUpdatePress,
  onCheckAgain,
  releaseNotes,
  version,
  storeOpenError,
}: MandatoryUpdateModalProps) {
  const releaseEntries = releaseNotes ? getReleaseEntries(releaseNotes) : [];

  return (
    <Dialog isOpen={visible} onOpenChange={() => {}}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-transparent" />
        {Platform.OS === "ios" ? (
          <GlassView
            intensity={40}
            tint="dark"
            className="absolute inset-0"
          />
        ) : (
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.8)" }]}
          />
        )}
        <View style={styles.container}>
          <Dialog.Content className="max-w-[360px] w-full rounded-2xl overflow-hidden bg-[#151518] p-0">
            <ScrollShadow color="#151518" LinearGradientComponent={LinearGradient}>
              <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
                <View style={styles.content}>
                  <View style={styles.header}>
                    <View style={styles.iconWrap}>
                      <AlertTriangle size={20} color="#facc15" />
                    </View>
                    <Text style={styles.title}>Update required</Text>
                  </View>

                  <Text style={styles.description}>
                    A newer version of CediWise is required to continue. Please update from
                    {Platform.OS === "android" ? " Google Play." : " the App Store."}
                  </Text>

                  {storeOpenError ? (
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {storeOpenError}
                    </Text>
                  ) : null}

                  {releaseEntries.length > 0 ? (
                    <Card padding="sm" style={styles.notesWrap}>
                      <View style={styles.notesHeader}>
                        <View>
                          <Text style={styles.notesKicker}>CEDIWISE UPDATES</Text>
                          <Text style={styles.notesLabel}>Changelog</Text>
                          <Text style={styles.notesCaption}>What changed in this release</Text>
                        </View>
                        {version ? (
                          <View style={styles.versionBadge}>
                            <Text style={styles.versionText}>v{version}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.notesList}>
                        {releaseEntries.map((entry, index) => (
                          <View key={`${index}-${entry}`} style={styles.noteRow}>
                            <View style={styles.noteTimeline}>
                              <View style={styles.noteDot} />
                              {index < releaseEntries.length - 1 ? (
                                <View style={styles.noteLine} />
                              ) : null}
                            </View>
                            <Card padding="sm" style={styles.noteCard}>
                              <Text style={styles.notesText}>{entry}</Text>
                            </Card>
                          </View>
                        ))}
                      </View>
                    </Card>
                  ) : null}

                  <Button
                    variant="primary"
                    size="md"
                    onPress={onUpdatePress}
                    className="w-full h-12 rounded-xl bg-emerald-500"
                  >
                    <Button.Label className="text-slate-950 font-semibold">
                      Update CediWise
                    </Button.Label>
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    isDisabled={checking}
                    onPress={onCheckAgain}
                    className="w-full h-12 rounded-xl bg-slate-700/70"
                    accessibilityLabel={checking ? "Checking update policy" : "Check again"}
                  >
                    <Button.Label className="text-slate-100 font-semibold">
                      {checking ? "Checking…" : "Check again"}
                    </Button.Label>
                  </Button>
                </View>
              </ScrollView>
            </ScrollShadow>
          </Dialog.Content>
        </View>
      </Dialog.Portal>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  content: {
    padding: 24,
    paddingTop: 28,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(250,204,21,0.14)",
  },
  title: {
    fontSize: 20,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
    flexShrink: 1,
  },
  description: {
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#94a3b8",
    lineHeight: 22,
    textAlign: "left",
  },
  errorText: {
    fontSize: 13,
    fontFamily: "Figtree-Medium",
    color: "#FCA5A5",
    lineHeight: 19,
  },
  notesWrap: { marginTop: 4, marginBottom: 8, gap: 14 },
  notesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  notesKicker: {
    fontSize: 9,
    fontFamily: "Figtree-Bold",
    color: "#86cda3",
    letterSpacing: 1.15,
  },
  notesCaption: {
    marginTop: 3,
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#94a3a0",
  },
  versionBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(110,231,183,0.25)",
    backgroundColor: "rgba(16,185,129,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  versionText: {
    fontSize: 11,
    fontFamily: "Figtree-Bold",
    color: "#a7f3c4",
  },
  notesList: {
    gap: 8,
  },
  noteRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
  },
  noteTimeline: {
    width: 10,
    alignItems: "center",
    paddingTop: 13,
  },
  noteDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#6ee7b7",
  },
  noteLine: {
    flex: 1,
    width: 1,
    minHeight: 18,
    backgroundColor: "rgba(110,231,183,0.3)",
  },
  noteCard: { flex: 1 },
  notesLabel: {
    marginTop: 4,
    fontSize: 17,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  notesText: {
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    color: "#e2e8f0",
    lineHeight: 21,
  },
});
