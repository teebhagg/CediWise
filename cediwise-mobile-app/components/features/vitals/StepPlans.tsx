import { useTierContext } from "@/contexts/TierContext";
import { useMobilePlanCatalog } from "@/hooks/useMobilePlanCatalog";
import { radius, smoothCorners } from "@/constants/radius";
import { trialDaysLeft } from "@/utils/trialDays";
import {
  bundledPlanPrice,
  formatMobilePlanPrice,
  type BundledBillingCycle,
  type BundledPlanTier,
} from "@/utils/planCatalog";
import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

function formatTrialEnd(trialEndsAt: string): string {
  return new Date(trialEndsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

type PlanRowProps = {
  name: string;
  summary: string;
  price: string;
  priceNote: string;
  badge?: string;
  highlight?: boolean;
  last?: boolean;
};

function PlanRow({ name, summary, price, priceNote, badge, highlight, last }: PlanRowProps) {
  return (
    <View style={[styles.row, !last && styles.rowDivider, highlight && styles.rowHighlight]}>
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <Text style={styles.rowName}>{name}</Text>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.rowSummary}>{summary}</Text>
      </View>
      <View style={styles.rowPrice}>
        <Text style={styles.priceValue}>{price}</Text>
        <Text style={styles.priceNote}>{priceNote}</Text>
      </View>
    </View>
  );
}

/** Last onboarding step: the trial, then the plans it leads to. */
export const StepPlans = memo(function StepPlans() {
  const { tier, effectiveTier, isOnTrial, trialEndsAt } = useTierContext();
  const { catalog } = useMobilePlanCatalog();

  const daysLeft = useMemo(() => trialDaysLeft(trialEndsAt), [trialEndsAt]);
  const inTrial = isOnTrial && !!trialEndsAt && daysLeft !== null;
  const smeInTrial = inTrial && effectiveTier === "sme";

  const priceFor = (tierKey: BundledPlanTier, cycle: BundledBillingCycle) => {
    const remote = catalog?.plans.find((entry) => entry.tier === tierKey);
    if (!remote) return bundledPlanPrice(tierKey, cycle);
    const billing = cycle === "quarterly" ? remote.quarterly : remote.monthly;
    return formatMobilePlanPrice(billing.amount_pesewas);
  };

  return (
    <View style={styles.root}>
      <Text style={styles.step}>Step 4 of 4</Text>
      <Text accessibilityRole="header" style={styles.title}>Plans and trial</Text>
      <Text style={styles.subtitle}>
        Your budget is ready. Explore everything free while your trial runs.
      </Text>

      <View style={styles.hero}>
        <Text style={styles.eyebrow}>{inTrial ? "Free trial" : "Your plan"}</Text>
        {inTrial && trialEndsAt && daysLeft !== null ? (
          <>
            <View style={styles.heroNumberRow}>
              <Text style={styles.heroNumber}>{daysLeft}</Text>
              <Text style={styles.heroUnit}>{daysLeft === 1 ? "day left" : "days left"}</Text>
            </View>
            <Text style={styles.heroCopy}>
              Full SME Ledger access until {formatTrialEnd(trialEndsAt)}.
            </Text>
          </>
        ) : (
          <Text style={styles.heroCopy}>
            {tier !== "free" ? "You are on a paid plan." : "No trial is running on this account."}
          </Text>
        )}
      </View>

      <Text style={styles.sectionLabel}>Plans</Text>
      <View style={styles.group}>
        <PlanRow
          name="Free"
          summary="Personal tax tools, paycheck breakdown, GRA tax rates."
          price="GHS 0"
          priceNote="forever"
        />
        <PlanRow
          name="Smart Budget"
          summary="Budgeting, debt payoff plans, recurring expenses and insights."
          price={priceFor("budget", "monthly")}
          priceNote={`/ month · ${priceFor("budget", "quarterly")} / quarter`}
          badge="Most popular"
          highlight
        />
        <PlanRow
          name="SME Ledger"
          summary="Smart Budget plus the sales and expenses ledger, VAT and reports."
          price={priceFor("sme", "monthly")}
          priceNote={`/ month · ${priceFor("sme", "quarterly")} / quarter`}
          badge={smeInTrial ? "In trial" : undefined}
          last
        />
      </View>

      <Text style={styles.footnote}>
        Paid plans open when your trial has 5 days or fewer left. Payment is secured by Paystack, and you can cancel anytime in Profile.
      </Text>
    </View>
  );
});

const HAIRLINE = "rgba(255,255,255,0.07)";

const styles = StyleSheet.create({
  root: { gap: 0 },
  step: {
    color: "#9CA3AF",
    fontFamily: "Figtree-Medium",
    fontSize: 13,
  },
  title: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 28,
    marginTop: 4,
    letterSpacing: -0.5,
  },
  subtitle: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
  },

  hero: {
    marginTop: 24,
    borderRadius: radius.card,
    ...smoothCorners,
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.22)",
    backgroundColor: "rgba(16,185,129,0.08)",
    paddingHorizontal: 22,
    paddingVertical: 20,
  },
  eyebrow: {
    color: "#34D399",
    fontFamily: "Figtree-SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  heroNumberRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    marginTop: 8,
  },
  heroNumber: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 48,
    lineHeight: 52,
    letterSpacing: -1,
  },
  heroUnit: {
    color: "#E2E8F0",
    fontFamily: "Figtree-Medium",
    fontSize: 17,
  },
  heroCopy: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },

  sectionLabel: {
    color: "#94A3B8",
    fontFamily: "Figtree-SemiBold",
    fontSize: 13,
    marginTop: 28,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  group: {
    borderRadius: radius.card,
    ...smoothCorners,
    borderWidth: 1,
    borderColor: HAIRLINE,
    backgroundColor: "rgba(18,22,33,0.9)",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
  },
  // Solid tint for the recommended plan, matching the pricing screen.
  rowHighlight: {
    backgroundColor: "#0B2A24",
  },
  rowText: { flex: 1, gap: 4 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowName: {
    color: "#FFFFFF",
    fontFamily: "Figtree-SemiBold",
    fontSize: 16,
  },
  rowSummary: {
    color: "#94A3B8",
    fontFamily: "Figtree-Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  rowPrice: { alignItems: "flex-end", gap: 2, maxWidth: 140 },
  priceValue: {
    color: "#FFFFFF",
    fontFamily: "Figtree-Bold",
    fontSize: 20,
    letterSpacing: -0.2,
  },
  priceNote: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
    textAlign: "right",
    lineHeight: 16,
  },
  badge: {
    borderRadius: radius.pill,
    backgroundColor: "rgba(16,185,129,0.14)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: "#34D399",
    fontFamily: "Figtree-SemiBold",
    fontSize: 11,
  },

  footnote: {
    color: "#64748B",
    fontFamily: "Figtree-Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 16,
    paddingHorizontal: 4,
  },
});
