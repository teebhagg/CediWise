import { Pressable } from "@/components/PlatformPressable";
import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import { Calculator, Check, ChevronRight } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";

export type RouteStep = { id: string; title: string; detail: string; href: Href; done: boolean; isCalculator?: boolean };

/** A numbered route, used by modules and learning paths. Each step joins the next by a line that turns green once it is done. */
export function StepRoute({ steps, nextId }: { steps: RouteStep[]; nextId?: string }) {
  return (
    <View>
      {steps.map((step, index) => {
        const isNext = step.id === nextId;
        const isLast = index === steps.length - 1;
        return (
          <Pressable
            key={step.id}
            accessibilityRole="button"
            accessibilityLabel={`Step ${index + 1}. ${step.title}. ${step.detail}.${step.done ? " Finished." : ""}`}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              router.push(step.href);
            }}
            style={({ pressed }) => [styles.step, pressed && styles.pressed]}
          >
            <View style={styles.rail}>
              <View style={[styles.marker, isNext && styles.markerNext, step.done && styles.markerDone]}>
                {step.done ? (
                  <Check size={18} color="#000000" strokeWidth={3} />
                ) : step.isCalculator ? (
                  <Calculator size={18} color={isNext ? "#34D399" : "#94A3B8"} />
                ) : (
                  <Text style={[styles.number, isNext && styles.numberNext]}>{index + 1}</Text>
                )}
              </View>
              {isLast ? null : <View style={[styles.line, step.done && styles.lineDone]} />}
            </View>
            <View style={[styles.text, isLast && styles.textLast]}>
              <Text style={styles.title}>{step.title}</Text>
              <Text style={styles.detail}>{step.detail}</Text>
            </View>
            <View style={styles.chevron}>
              <ChevronRight size={20} color="#94A3B8" />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const MARKER = 40;

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: 16 },
  pressed: { opacity: 0.7 },
  rail: { width: MARKER, alignItems: "center" },
  marker: { width: MARKER, height: MARKER, borderRadius: MARKER / 2, alignItems: "center", justifyContent: "center", backgroundColor: "#1E293B" },
  markerNext: { backgroundColor: "rgba(16,185,129,0.2)" },
  markerDone: { backgroundColor: "#10B981" },
  number: { fontSize: 16, fontFamily: "Figtree-Bold", color: "#94A3B8" },
  numberNext: { color: "#34D399" },
  line: { flex: 1, width: 2, borderRadius: 1, marginVertical: 6, backgroundColor: "#1E293B" },
  lineDone: { backgroundColor: "#10B981" },
  text: { flex: 1, paddingBottom: 32 },
  textLast: { paddingBottom: 0 },
  title: { fontSize: 17, lineHeight: 23, fontFamily: "Figtree-Medium", color: "#F1F5F9" },
  detail: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Regular", color: "#94A3B8", marginTop: 2 },
  chevron: { height: MARKER, justifyContent: "center" },
});
