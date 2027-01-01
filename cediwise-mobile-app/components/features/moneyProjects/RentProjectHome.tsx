import { AppDialog } from "@/components/AppDialog";
import { AppTextField } from "@/components/AppTextField";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import type { useRentProject } from "@/hooks/useRentProject";
import type { RentProject } from "@/stores/moneyProjectsStore";
import { cedis, longDate } from "@/utils/moneyProjects/format";
import { parseAmount, type RentPlan } from "@/utils/moneyProjects/rentAdvance";
import { uuidv4 } from "@/utils/uuid";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import moment from "moment";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { projectStyles as styles } from "./projectStyles";
import { RentMonths } from "./RentMonths";
import { RENT_LESSON_HREF } from "./RentSetup";

export function RentProjectHome({ rent, project, plan, onEdit, track }: {
  rent: ReturnType<typeof useRentProject>;
  project: RentProject;
  plan: RentPlan;
  onEdit: () => void;
  track: (step: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<"amount" | "stop" | null>(null);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | undefined>();
  // Kept until the save works, so trying again replaces the entry instead of adding a second one.
  const entryId = useRef(uuidv4());

  const run = async (step: string, action: () => Promise<void>) => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await action();
      track(step);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return true;
    } catch {
      setError("We couldn’t save that. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const record = async (amount: number) => {
    const saved = await run("recorded", () => rent.record(entryId.current, amount));
    if (saved) entryId.current = uuidv4();
    return saved;
  };
  const recordTyped = async () => {
    const amount = parseAmount(typed);
    if (!amount) {
      setTypedError("Enter an amount above zero, like 250.");
      return;
    }
    setAsking(null);
    if (await record(amount)) setTyped("");
  };

  const end = async (status: "done" | "stopped") => {
    if (await run(status === "done" ? "finished" : "stopped", () => rent.update({ status }))) router.back();
  };

  const limit = plan.monthly ?? plan.remaining;
  const { cycle, category } = rent;
  const nextPayday = cycle ? moment(cycle.endDate).add(1, "day").format("D MMMM") : null;

  return (
    <View style={{ gap: 24 }}>
      <View>
        <Text accessibilityRole="header" style={styles.amount}>{cedis(plan.saved)}</Text>
        <Text style={styles.body}>
          saved of {cedis(plan.target)}, due {longDate(project.dueDate)}
        </Text>
      </View>

      {plan.state === "done" ? (
        <Card tone="accent" style={{ gap: 16 }}>
          <Text style={styles.heading}>Your rent advance is covered</Text>
          <Text style={styles.body}>You’ve recorded the full {cedis(plan.target)}. Finish the project when you’ve paid it.</Text>
          <PrimaryButton loading={busy} onPress={() => void end("done")}>Finish project</PrimaryButton>
        </Card>
      ) : !cycle ? (
        <Card style={{ gap: 16 }}>
          <Text style={styles.heading}>Set up this month’s budget</Text>
          <Text style={styles.body}>What you put aside is recorded in your budget, and you don’t have one for this month yet.</Text>
          <PrimaryButton onPress={() => router.push("/(tabs)/(budget)")}>Go to Budget</PrimaryButton>
        </Card>
      ) : !category ? (
        <Card style={{ gap: 16 }}>
          <Text style={styles.heading}>{project.budgetLinkedAt ? "Rent advance is no longer in your budget" : "Add the plan to your budget"}</Text>
          <Text style={styles.body}>
            This adds a Rent advance category to your savings, with a limit of {cedis(limit)} a month.
            {project.budgetLinkedAt ? " Amounts you recorded that are still in your budget count towards the total." : ""}
          </Text>
          <PrimaryButton loading={busy} onPress={() => void run("added_to_budget", () => rent.addToBudget(limit))}>Add to my budget</PrimaryButton>
        </Card>
      ) : rent.answeredThisMonth ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.heading}>
            {rent.savedThisMonth > 0 ? `${cedis(rent.savedThisMonth)} put aside this month` : "Nothing this month"}
          </Text>
          <Text style={styles.body}>
            {plan.monthly !== null
              ? `Next: ${cedis(plan.monthly)} ${cycle.incomeMode === "variable" ? "from" : "after payday on"} ${nextPayday}.${rent.savedThisMonth > 0 ? "" : " We’ve spread the rest over the months left."}`
              : `${cedis(plan.remaining)} still to go by ${longDate(project.dueDate)}.`}
          </Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAsking("amount")} style={styles.linkRow}>
            <Text style={styles.link}>{rent.savedThisMonth > 0 ? "Record more" : "Record an amount after all"}</Text>
          </Pressable>
        </View>
      ) : (
        <Card style={{ gap: 12 }}>
          <Text style={styles.heading}>
            {plan.monthly !== null ? `Did you put ${cedis(limit)} aside this month?` : `You still need ${cedis(limit)}`}
          </Text>
          {plan.monthly !== null ? (
            <PrimaryButton loading={busy} onPress={() => void record(limit)}>{`Yes, ${cedis(limit)}`}</PrimaryButton>
          ) : null}
          <SecondaryButton disabled={busy} onPress={() => setAsking("amount")}>
            {plan.monthly !== null ? "A different amount" : "Record an amount"}
          </SecondaryButton>
          {plan.monthly !== null ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void run("skipped", () => rent.update({ skippedCycleStart: cycle.startDate }))}
              style={[styles.linkRow, { alignItems: "center" }]}
            >
              <Text style={styles.link}>Not this month</Text>
            </Pressable>
          ) : null}
        </Card>
      )}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

      {rent.months.length > 0 ? <RentMonths months={rent.months} /> : null}

      <View>
        {category && !rent.answeredThisMonth && plan.state !== "done" && category.limitAmount !== limit ? (
          <Pressable accessibilityRole="button" disabled={busy} style={styles.linkRow}
            onPress={() => void run("budget_updated", () => rent.addToBudget(limit))}>
            <Text style={styles.link}>Change my budget from {cedis(category.limitAmount)} to {cedis(limit)}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={onEdit} style={styles.linkRow}>
          <Text style={styles.link}>Change rent or due date</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => router.push(RENT_LESSON_HREF)} style={styles.linkRow}>
          <Text style={styles.link}>Read the rent advance lesson</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setAsking("stop")} style={styles.linkRow}>
          <Text style={[styles.link, { color: "#94A3B8" }]}>Stop this project</Text>
        </Pressable>
        <Text style={[styles.small, { marginTop: 8 }]}>CediWise records what you tell it. It doesn’t hold or move your money.</Text>
      </View>

      <AppDialog
        visible={asking === "amount"}
        onOpenChange={(open) => { if (!open) setAsking(null); }}
        title="How much did you put aside?"
        primaryLabel="Record it"
        onPrimary={recordTyped}
        secondaryLabel="Cancel"
        onSecondary={() => setAsking(null)}
        revealActionsOnKeyboard
      >
        <AppTextField
          label="Amount (₵)"
          value={typed}
          onChangeText={(text) => { setTyped(text); setTypedError(undefined); }}
          keyboardType="decimal-pad"
          error={typedError}
        />
      </AppDialog>
      <AppDialog
        visible={asking === "stop"}
        onOpenChange={(open) => { if (!open) setAsking(null); }}
        title="Stop this project?"
        description="Its reminders stop too. The Rent advance category and everything you’ve recorded stay in your budget."
        primaryLabel="Stop project"
        onPrimary={async () => {
          setAsking(null);
          await end("stopped");
        }}
        secondaryLabel="Keep going"
        onSecondary={() => setAsking(null)}
      />
    </View>
  );
}
