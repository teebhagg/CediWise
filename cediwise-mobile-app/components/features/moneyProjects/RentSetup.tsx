import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import type { ProjectDetails, useRentProject } from "@/hooks/useRentProject";
import { cedis, longDate, plural } from "@/utils/moneyProjects/format";
import { planRentAdvance, RENT_ACT_MAX_MONTHS, type SavingsSource } from "@/utils/moneyProjects/rentAdvance";
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { projectStyles as styles } from "./projectStyles";
import { RentDetailsForm } from "./RentDetailsForm";

export const RENT_LESSON_HREF = "/literacy/lesson/mod01-savings-04" as const;
export type SetupStep = "rent" | "know" | "plan" | "budget";

/** Four short steps from "what is your rent" to a plan in the budget. Nothing is saved before the last one. */
export function RentSetup({ rent, knownRent, details, onDetails, takeFrom, onTakeFrom, step, onStep, track }: {
  rent: ReturnType<typeof useRentProject>;
  knownRent: number | null;
  details: ProjectDetails | null;
  onDetails: (details: ProjectDetails) => void;
  takeFrom: SavingsSource | null;
  onTakeFrom: (source: SavingsSource | null) => void;
  step: SetupStep;
  onStep: (step: SetupStep) => void;
  track: (step: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (step === "rent" || !details) {
    return (
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={styles.title}>What will you need to pay?</Text>
        <Text style={[styles.body, { marginBottom: 12 }]}>We’ll work out how much to put aside each month.</Text>
        <RentDetailsForm
          initial={details ?? { monthlyRent: knownRent, advanceMonths: 6, savedBefore: 0, dueDate: null }}
          submitLabel="Next"
          onSubmit={(next) => { onDetails(next); onStep("know"); }}
        />
      </View>
    );
  }

  const target = details.monthlyRent * details.advanceMonths;
  const plan = planRentAdvance({ ...details, recorded: 0, answeredThisMonth: false, today: rent.today });

  if (step === "know") {
    return (
      <View style={{ gap: 16 }}>
        <Text accessibilityRole="header" style={styles.title}>Before you save</Text>
        <Text style={styles.body}>
          Under the Rent Act, 1963 (Act 220), a landlord may not demand more than six months’ rent in advance for a tenancy longer than six months. Changes have been discussed, so confirm the current rule with the Rent Control Department.
        </Text>
        {details.advanceMonths > RENT_ACT_MAX_MONTHS ? (
          <Card tone="warning" padding="sm">
            <Text style={styles.body}>
              You entered {details.advanceMonths} months, which is more than six. You can still plan for it, but ask Rent Control first.
            </Text>
          </Card>
        ) : null}
        <Text style={styles.body}>
          Your advance is {plural(details.advanceMonths, "month")} at {cedis(details.monthlyRent)}, so{" "}
          <Text style={styles.strong}>{cedis(target)}</Text>.
          {details.savedBefore > 0 ? ` You have ${cedis(details.savedBefore)}, which leaves ${cedis(plan.remaining)}.` : ""}
        </Text>
        <Text style={styles.body}>Keep rent money apart from spending money, such as in a separate account or wallet.</Text>
        <Pressable accessibilityRole="link" onPress={() => router.push(RENT_LESSON_HREF)} style={styles.linkRow}>
          <Text style={styles.link}>Read the full lesson</Text>
        </Pressable>
        <PrimaryButton onPress={() => onStep("plan")}>See my plan</PrimaryButton>
      </View>
    );
  }

  const limit = plan.monthly ?? plan.remaining;
  const fit = rent.fitFor(limit);
  const source = fit.status === "short" ? rent.sourceFor(fit.shortBy) : null;

  if (step === "plan") {
    return (
      <View style={{ gap: 16 }}>
        <Text accessibilityRole="header" style={styles.title}>Your plan</Text>
        <View>
          <Text style={styles.amount}>{cedis(limit)}</Text>
          <Text style={styles.body}>
            {plan.monthly !== null
              ? `each month for ${plural(plan.monthsLeft, "month")}, ready by ${longDate(details.dueDate)}`
              : `needed by ${longDate(details.dueDate)}. That is less than a month away, so there is no monthly plan.`}
          </Text>
        </View>
        {fit.status === "fits" ? (
          <Card tone="accent" padding="sm">
            <Text style={styles.body}>This fits. {cedis(fit.free)} of your monthly savings isn’t planned for anything else.</Text>
          </Card>
        ) : fit.status === "short" ? (
          <Card tone="warning" padding="sm" style={{ gap: 4 }}>
            <Text style={styles.body}>
              {fit.free > 0
                ? `Your savings plan has ${cedis(fit.free)} free, so you are ${cedis(fit.shortBy)} short each month.`
                : "Your monthly savings are already planned for other things."}
            </Text>
            {source ? (
              <Pressable accessibilityRole="button" onPress={() => { onTakeFrom(source); onStep("budget"); }} style={styles.linkRow}>
                <Text style={styles.link}>Take {cedis(source.limit - source.newLimit)} from {source.name}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => onStep("rent")} style={styles.linkRow}>
              <Text style={styles.link}>Choose a later date</Text>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => router.push("/budget/categories")} style={styles.linkRow}>
              <Text style={styles.link}>Lower another category</Text>
            </Pressable>
          </Card>
        ) : (
          <Text style={styles.body}>We can’t tell if this fits yet, because you don’t have a budget for this month.</Text>
        )}
        <PrimaryButton onPress={() => { onTakeFrom(null); onStep("budget"); }}>Next</PrimaryButton>
      </View>
    );
  }

  const finish = async (withBudget: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await rent.start(details, withBudget ? { limit, takeFrom } : null);
      track("started");
      if (withBudget) track("added_to_budget");
    } catch {
      setError("We couldn’t save your plan. Try again.");
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <Text accessibilityRole="header" style={styles.title}>{rent.cycle ? "Add it to your budget" : "Save your plan"}</Text>
      <Text style={styles.body}>
        {!rent.cycle
          ? "You don’t have a budget for this month yet. Save the plan now and add it to your budget once you’ve set one up."
          : rent.category
            ? `Your Rent advance category will change from ${cedis(rent.category.limitAmount)} to ${cedis(limit)} a month.`
            : `This adds a Rent advance category to your savings, with a limit of ${cedis(limit)} a month.`}
        {!rent.cycle ? "" : takeFrom
          ? ` ${takeFrom.name} goes down from ${cedis(takeFrom.limit)} to ${cedis(takeFrom.newLimit)}. Nothing else changes.`
          : " Nothing else changes."}
      </Text>
      <Text style={styles.small}>CediWise records what you tell it. It doesn’t hold or move your money.</Text>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <PrimaryButton loading={saving} onPress={() => void finish(Boolean(rent.cycle))}>
        {rent.cycle ? "Add to my budget" : "Save my plan"}
      </PrimaryButton>
      {rent.cycle ? <SecondaryButton disabled={saving} onPress={() => void finish(false)}>Save the plan only</SecondaryButton> : null}
    </View>
  );
}
