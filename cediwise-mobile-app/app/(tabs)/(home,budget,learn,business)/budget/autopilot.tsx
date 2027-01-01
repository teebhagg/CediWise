import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import moment from "moment";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { AutomaticChangeCard } from "@/components/features/budget/AutomaticChangeCard";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useDueBills, useToday } from "@/hooks/useAutomation";
import { useAutopilot } from "@/hooks/useAutopilot";
import { enablePushNotifications, getNotificationsEnabled } from "@/services/notifications";
import { useAutomationStore } from "@/stores/automationStore";
import { useBudgetStore } from "@/stores/budgetStore";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { listAutomaticChanges } from "@/utils/automaticChanges";
import { nextBill } from "@/utils/autopilot";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";

function SwitchRow({ title, body, value, disabled, onChange, main }: {
  title: string; body: string; value: boolean; disabled: boolean; onChange: (on: boolean) => void; main?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.grow}>
        <Text style={main ? projectStyles.heading : [projectStyles.body, projectStyles.strong]}>{title}</Text>
        <Text style={projectStyles.small}>{body}</Text>
      </View>
      <Switch accessibilityLabel={title} accessibilityHint={body} value={value} disabled={disabled}
        trackColor={{ false: "#334155", true: "#22C55E" }} thumbColor="#fff"
        onValueChange={(on) => { void Haptics.selectionAsync().catch(() => undefined); onChange(on); }} />
    </View>
  );
}

function LinkRow({ title, value, onPress }: { title: string; value: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${value}`} onPress={onPress} style={styles.row}>
      <View style={styles.grow}>
        <Text style={[projectStyles.body, projectStyles.strong]}>{title}</Text>
        <Text style={projectStyles.small}>{value}</Text>
      </View>
      <ChevronRight size={18} color="#94A3B8" />
    </Pressable>
  );
}

const STATUS = { on: "On", partly: "Partly on", off: "Off" } as const;

/** One switch for the regular budget work, what it needs, and what it has done. */
export default function AutopilotScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { showSuccess, showInfo } = useAppToast();
  const autopilot = useAutopilot();
  const today = useToday();
  const due = useDueBills();
  const { rollovers, loggedBills } = useAutomationStore();
  useEffect(() => { if (autopilot.ready) void useAutomationStore.getState().refresh(); }, [autopilot.ready]);
  const cycle = useBudgetStore((store) => (store.userId === userId
    ? store.state?.cycles.find((c) => c.startDate <= today && c.endDate >= today) : undefined));
  const income = useProfileVitalsStore((store) => store.vitals);
  const allBills = useRecurringExpensesStore((store) => store.recurringExpenses);
  const bills = allBills.filter((bill) => bill.userId === userId && bill.isActive);
  const next = nextBill(bills, new Date());
  const changes = listAutomaticChanges(rollovers, loggedBills);

  const [warnings, setWarnings] = useState<boolean | null>(null);
  useFocusEffect(useCallback(() => {
    let current = true;
    if (userId) void getNotificationsEnabled(userId).then((on) => { if (current) setWarnings(on); }).catch(() => undefined);
    return () => { current = false; };
  }, [userId]));
  const turnOnWarnings = async () => {
    if (!userId) return;
    const on = await enablePushNotifications(userId).catch(() => false);
    setWarnings(on);
    if (on) showSuccess("Reminders are on", "You can turn them off in your profile.");
    else showInfo("Reminders are still off", "Allow notifications for CediWise in your phone's settings, then try again.");
  };

  return (
    <View style={styles.screen}>
      <StandardHeader title="Autopilot" leading={<BackButton />} centered />
      <ScrollView {...headerScrollIndicator} contentContainerStyle={{
        paddingHorizontal: 20, paddingTop: getStandardHeaderBodyOffsetTop(insets.top), paddingBottom: insets.bottom + 120, gap: 16,
      }}>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={projectStyles.title}>You get paid. CediWise does the budget work.</Text>
          <Text style={projectStyles.body}>It keeps your records up to date. It never moves money in your bank or MoMo, and it asks before changing a limit.</Text>
        </View>

        {autopilot.ready ? (
          <Card padding="sm">
            {autopilot.paid ? (
              <SwitchRow main title="Autopilot" body={STATUS[autopilot.state]} value={autopilot.state === "on"} disabled={autopilot.saving}
                onChange={(on) => void autopilot.setAll(on)} />
            ) : null}
            <View style={autopilot.paid ? styles.line : null}>
              <SwitchRow title="Leftover money to Savings" body="Recorded when each budget cycle ends." value={autopilot.savings}
                disabled={autopilot.saving} onChange={(on) => void autopilot.setSavings(on)} />
            </View>
            <View style={styles.line}>
              {autopilot.paid ? (
                <SwitchRow title="Regular bills"
                  body={!autopilot.bills && due.length > 0
                    ? `${due.length === 1 ? "1 bill" : `${due.length} bills`} due this week will be logged when you turn this on.`
                    : "Logged on the day they are due, when you open the app on this phone."}
                  value={autopilot.bills} disabled={autopilot.saving} onChange={autopilot.setBills} />
              ) : (
                <View style={styles.offer}>
                  <Text style={[projectStyles.body, projectStyles.strong]}>Regular bills</Text>
                  <Text style={projectStyles.small}>With Smart Budget, each bill is logged for you on the day it is due.</Text>
                  <PrimaryButton style={styles.plans} onPress={() => router.push({ pathname: "/upgrade", params: { planKey: "budget_monthly" } })}>See plans</PrimaryButton>
                </View>
              )}
            </View>
          </Card>
        ) : null}

        <Text accessibilityRole="header" style={[projectStyles.heading, styles.section]}>What it needs from you</Text>
        <Card padding="sm">
          <LinkRow title={cycle?.incomeMode === "variable" ? "Budget month starts" : "Payday"} value={cycle ? `Day ${cycle.paydayDay} of each month` : "Set up your budget first"}
            onPress={() => router.push(cycle ? "/budget/settings" : "/budget")} />
          <View style={styles.line}>
            <LinkRow title="Income and fixed costs" value={income ? "Added. Keep it current" : "Add your take-home pay"} onPress={() => router.push("/vitals?mode=edit")} />
          </View>
          {autopilot.paid ? (
            <View style={styles.line}>
              <LinkRow title="Regular bills"
                value={bills.length === 0 ? "Add rent, data, electricity and others"
                  : `${bills.length} added${next ? `. Next: ${next.name}, ${moment(next.date).format("D MMMM")}` : ""}`}
                onPress={() => router.push("/recurring-expenses")} />
            </View>
          ) : null}
          {warnings === false ? (
            <View style={styles.line}>
              <LinkRow title="Reminders" value="Off. Turn them on to hear about bills and limits" onPress={() => void turnOnWarnings()} />
            </View>
          ) : null}
        </Card>

        {changes.length > 0 ? (
          <>
            <Text accessibilityRole="header" style={[projectStyles.heading, styles.section]}>Done for you</Text>
            {changes.slice(0, 2).map((change) => <AutomaticChangeCard key={`${change.kind}:${change.at}:${change.title}`} change={change} />)}
            {changes.length > 2 ? (
              <Pressable accessibilityRole="button" style={projectStyles.linkRow} onPress={() => router.push("/budget/automatic")}>
                <Text style={projectStyles.link}>See all</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000000" },
  intro: { gap: 8 },
  section: { marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 10 },
  grow: { flex: 1 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#334155" },
  offer: { paddingVertical: 12 },
  plans: { marginTop: 12 },
});
