/**
 * SME Ledger — read-only transaction detail.
 * Edit flow lives on batch-transaction so view vs change stays visually distinct.
 */

import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StandardHeader, DEFAULT_STANDARD_HEIGHT } from "@/components/CediWiseHeader";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { PAYMENT_METHOD_LABELS } from "@/types/sme";
import * as Haptics from "expo-haptics";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ArrowDownRight, ArrowUpRight, Pencil, Repeat } from "lucide-react-native";
import { logAgainRouteParams } from "@/utils/smeSuggestionPrefill";
import { useCallback, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { supabase } from "@/utils/supabase";
import { loadSMEQueue } from "@/utils/smeStorage";
import { resolveSMETransactionConflict } from "@/utils/smeSync";
import { toUserFacingMessage } from '@/utils/plainErrorMessage';

type AuditEvent = {
  id: string;
  action: "created" | "corrected" | "deleted";
  reason: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  recorded_at: string;
};

function formatGHS(amount: number) {
  return `GH₵${amount.toLocaleString("en-GH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function TransactionDetailScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sme = useSmeLedger();
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState(false);
  const [hasCorrectionConflict, setHasCorrectionConflict] = useState(false);
  const [canKeepLocalCorrection, setCanKeepLocalCorrection] = useState(false);
  const [conflictResolving, setConflictResolving] = useState(false);

  const resolveConflict = useCallback(async (resolution: "keep_local" | "use_server") => {
    if (!id || !sme.userId) return;
    setConflictResolving(true);
    try {
      const result = await resolveSMETransactionConflict(sme.userId, id, resolution);
      if (!result.ok) {
        Alert.alert("Could not resolve correction", toUserFacingMessage(result.error, "Refresh and try again."));
        return;
      }
      setHasCorrectionConflict(false);
    } catch (error) {
      Alert.alert("Could not resolve correction", toUserFacingMessage(error, "Refresh and try again."));
    } finally {
      setConflictResolving(false);
    }
  }, [id, sme.userId]);

  const tx = useMemo(
    () => sme.transactions.find((t) => t.id === id) ?? null,
    [sme.transactions, id],
  );

  useFocusEffect(useCallback(() => {
    let active = true;
    if (id && sme.userId) {
      void loadSMEQueue(sme.userId).then((queue) => {
        if (active) {
          const conflictItems = queue.items.filter((item) =>
            item.kind.endsWith("transaction") && item.payload.id === id &&
            (item.terminalOutcome === "conflict" || item.terminalOutcome === "not_found"),
          );
          setHasCorrectionConflict(conflictItems.length > 0);
          setCanKeepLocalCorrection(conflictItems.some((item) =>
            item.kind === "sme_delete_transaction" ||
            (item.kind === "sme_update_transaction" && item.payload.patch && typeof item.payload.patch === "object"),
          ));
        }
      });
    } else {
      setHasCorrectionConflict(false);
      setCanKeepLocalCorrection(false);
    }
    async function loadAuditHistory() {
      setAuditLoading(true);
      setAuditError(false);
      if (!id || !sme.userId || !supabase) {
        if (active) {
          setAuditEvents([]);
          setAuditError(true);
          setAuditLoading(false);
        }
        return;
      }
      try {
        const { data, error } = await supabase
          .from("sme_transaction_audit_events")
          .select("id, action, reason, before_data, after_data, recorded_at")
          .eq("user_id", sme.userId)
          .eq("transaction_id", id)
          .order("recorded_at", { ascending: false });
        if (!active) return;
        if (error) {
          setAuditEvents([]);
          setAuditError(true);
        } else {
          setAuditEvents((data ?? []) as AuditEvent[]);
        }
      } catch {
        if (!active) return;
        setAuditEvents([]);
        setAuditError(true);
      } finally {
        if (active) setAuditLoading(false);
      }
    }
    void loadAuditHistory();
    return () => {
      active = false;
    };
  }, [id, sme.userId]));

  const headerPad = insets.top + DEFAULT_STANDARD_HEIGHT;

  if (!id) {
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ title: "Transaction details", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} />
        <View style={[styles.centered, { paddingTop: headerPad }]}>
          <Text style={styles.mutedTitle}>Not found</Text>
          <Text style={styles.mutedBody}>
            This transaction may have been removed or is still syncing.
          </Text>
        </View>
      </View>
    );
  }

  if (!tx) {
    return (
      <View style={styles.root}>
        <Stack.Screen options={{
        title: "Transaction details",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
      }} />
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: headerPad + 8, paddingBottom: insets.bottom + 28 },
          ]}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
          <Text style={styles.mutedTitle}>Transaction removed or still syncing</Text>
          {hasCorrectionConflict ? (
            <CorrectionConflict
              resolving={conflictResolving}
              canKeepLocal={canKeepLocalCorrection}
              onKeepLocal={() => void resolveConflict("keep_local")}
              onUseServer={() => Alert.alert(
                "Use the saved version?",
                "This removes the pending local correction and restores the latest saved transaction.",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Use saved version", style: "destructive", onPress: () => void resolveConflict("use_server") },
                ],
              )}
            />
          ) : null}
          <CorrectionHistory events={auditEvents} loading={auditLoading} unavailable={auditError} />
        </ScrollView>
      </View>
    );
  }

  const paymentLabel =
    tx.paymentMethod != null ? PAYMENT_METHOD_LABELS[tx.paymentMethod] : "—";

  return (
    <View style={styles.root}>
      <StandardHeader title="Transaction details" leading={<BackButton />} centered />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: headerPad + 8, paddingBottom: insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <Text style={styles.viewOnlyHint}>Read-only summary</Text>
        {hasCorrectionConflict ? (
          <CorrectionConflict
            resolving={conflictResolving}
          canKeepLocal={canKeepLocalCorrection}
            onKeepLocal={() => void resolveConflict("keep_local")}
            onUseServer={() => Alert.alert(
              "Use the saved version?",
              "This removes the pending local correction and restores the latest saved transaction.",
              [
                { text: "Cancel", style: "cancel" },
                { text: "Use saved version", style: "destructive", onPress: () => void resolveConflict("use_server") },
              ],
            )}
          />
        ) : null}
        <Card style={styles.heroCard}>
          <View
            style={[
              styles.typeRow,
              tx.type === "income" ? styles.typeIncome : styles.typeExpense,
            ]}>
            {tx.type === "income" ? (
              <ArrowUpRight color="#10B981" size={20} />
            ) : (
              <ArrowDownRight color="#F87171" size={20} />
            )}
            <Text style={styles.typeLabel}>
              {tx.type === "income" ? "Income (sale)" : "Expense"}
            </Text>
          </View>
          <Text style={styles.amount} accessibilityRole="text">
            {tx.type === "income" ? "+" : "−"}
            {formatGHS(tx.amount)}
          </Text>
          <Text style={styles.description}>{tx.description}</Text>
        </Card>

        <View style={styles.facts}>
          <Fact label="Category" value={tx.category} />
          <Fact label="Date" value={formatDate(tx.transactionDate)} />
          <Fact label="Payment" value={paymentLabel} />
          {tx.vatApplicable ? (
            <Fact
              label="VAT"
              value={tx.vatAmount > 0 ? formatGHS(tx.vatAmount) : "Included / n/a"}
            />
          ) : null}
          {tx.notes ? <Fact label="Notes" value={tx.notes} multiline /> : null}
        </View>

        <CorrectionHistory events={auditEvents} loading={auditLoading} unavailable={auditError} />

        <PrimaryButton
          accessibilityLabel="Edit transaction"
          onPress={() => {
            try {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            } catch {
              /* ignore */
            }
            router.push({
              pathname: "/sme/batch-transaction",
              params: { editId: tx.id },
            });
          }}
          style={styles.editCta}>
          <View style={styles.editRow}>
            <Pencil color="#020617" size={18} />
            <Text style={styles.editLabel}>Edit transaction</Text>
          </View>
        </PrimaryButton>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Log ${tx.description} again`}
          accessibilityHint="Opens a new entry filled in from this one. Nothing is saved until you confirm."
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push({
              pathname: "/sme/batch-transaction",
              params: logAgainRouteParams(tx),
            });
          }}
          style={styles.logAgain}
        >
          <Repeat color="#6EE7B7" size={18} />
          <Text style={styles.logAgainText}>Log {tx.description} again</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function CorrectionConflict({
  resolving,
  canKeepLocal,
  onKeepLocal,
  onUseServer,
}: {
  resolving: boolean;
  canKeepLocal: boolean;
  onKeepLocal: () => void;
  onUseServer: () => void;
}) {
  return (
    <View style={styles.conflictBox} accessibilityRole="alert">
      <Text style={styles.conflictTitle}>This change conflicts with a newer saved version</Text>
      <Text style={styles.conflictBody}>
        {canKeepLocal
          ? "Keep your change to apply only its edited fields to the latest saved version, or use the saved version and discard queued changes for this transaction."
          : "This older change cannot be safely replayed. Use the saved version, then enter a new correction if needed."}
      </Text>
      {canKeepLocal ? <Pressable
        accessibilityRole="button"
        accessibilityLabel="Keep my correction and apply edited fields to the saved version"
        accessibilityState={{ disabled: resolving }}
        disabled={resolving}
        onPress={onKeepLocal}
        style={styles.conflictAction}
      >
        <Text style={styles.conflictActionText}>Keep my change</Text>
      </Pressable> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use the saved version and discard my queued correction"
        accessibilityState={{ disabled: resolving }}
        disabled={resolving}
        onPress={onUseServer}
        style={styles.conflictAction}
      >
        <Text style={styles.conflictSecondaryText}>Use saved version</Text>
      </Pressable>
    </View>
  );
}

function formatAuditDiff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const labels: Record<string, string> = {
    amount: "Amount",
    description: "Description",
    category: "Category",
    transaction_date: "Date",
    type: "Type",
    payment_method: "Payment method",
    vat_applicable: "VAT applicability",
    vat_amount: "VAT amount",
    notes: "Notes",
  };
  const changed = Object.entries(labels).flatMap(([key, label]) =>
    JSON.stringify(before[key]) === JSON.stringify(after[key])
      ? []
      : [`${label}: ${String(before[key] ?? "—")} → ${String(after[key] ?? "—")}`],
  );
  return changed.length ? changed.join("\n") : "Transaction details updated";
}

function CorrectionHistory({
  events,
  loading,
  unavailable,
}: {
  events: AuditEvent[];
  loading: boolean;
  unavailable: boolean;
}) {
  return (
    <View style={styles.historySection} accessibilityLabel="Transaction audit history">
      <Text style={styles.historyTitle}>Correction history</Text>
      {loading ? (
        <Text style={styles.historyStatus} accessibilityLiveRegion="polite">Loading history…</Text>
      ) : unavailable ? (
        <Text style={styles.historyStatus} accessibilityLiveRegion="polite">
          History is unavailable. Try again later.
        </Text>
      ) : events.length === 0 ? (
        <Text style={styles.historyStatus}>No history is available for this transaction.</Text>
      ) : events.map((event) => (
        <View key={event.id} style={styles.historyEvent}>
          <Text style={styles.historyAction}>
            {event.action === "corrected" ? "Corrected" : event.action === "created" ? "Created" : "Removed"}
          </Text>
          <Text style={styles.historyDate}>{formatDate(event.recorded_at)}</Text>
          {event.reason ? <Text style={styles.historyReason}>{event.reason}</Text> : null}
          {event.action === "corrected" && event.before_data && event.after_data ? (
            <Text style={styles.historyDiff}>
              {formatAuditDiff(event.before_data, event.after_data)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Fact({
  label,
  value,
  multiline,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  return (
    <View style={styles.factRow}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, multiline && styles.factValueMultiline]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  conflictBox: {
    gap: 10,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.4)",
    backgroundColor: "rgba(120, 53, 15, 0.2)",
  },
  conflictTitle: { color: "#FDE68A", fontSize: 15, fontWeight: "700" },
  conflictBody: { color: "#CBD5E1", fontSize: 13, lineHeight: 19 },
  conflictAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  conflictActionText: { color: "#6EE7B7", fontSize: 14, fontWeight: "700" },
  conflictSecondaryText: { color: "#FCA5A5", fontSize: 14, fontWeight: "600" },
  root: {
    flex: 1,
    backgroundColor: "#000",
  },
  scroll: {
    paddingHorizontal: 20,
    gap: 20,
  },
  viewOnlyHint: {
    color: "#64748B",
    fontSize: 13,
    fontFamily: "Figtree-Medium",
  },
  heroCard: {
    padding: 22,
    borderRadius: 20,
    gap: 12,
  },
  typeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  typeIncome: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
  },
  typeExpense: {
    backgroundColor: "rgba(248, 113, 113, 0.12)",
  },
  typeLabel: {
    color: "#E2E8F0",
    fontSize: 12,
    fontFamily: "Figtree-SemiBold",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  amount: {
    color: "#fff",
    fontSize: 32,
    fontFamily: "Figtree-Bold",
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  description: {
    color: "#94A3B8",
    fontSize: 16,
    fontFamily: "Figtree-Medium",
    lineHeight: 22,
  },
  facts: {
    gap: 0,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.15)",
  },
  historySection: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.15)",
  },
  historyTitle: {
    color: "#F1F5F9",
    fontSize: 15,
    fontFamily: "Figtree-SemiBold",
  },
  historyStatus: {
    color: "#94A3B8",
    fontSize: 14,
    lineHeight: 20,
  },
  historyEvent: {
    gap: 5,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148, 163, 184, 0.15)",
  },
  historyAction: {
    color: "#6EE7B7",
    fontSize: 13,
    fontFamily: "Figtree-SemiBold",
  },
  historyDate: {
    color: "#64748B",
    fontSize: 12,
  },
  historyReason: {
    color: "#E2E8F0",
    fontSize: 14,
    lineHeight: 20,
  },
  historyDiff: {
    color: "#94A3B8",
    fontSize: 12,
    lineHeight: 18,
  },
  factRow: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    gap: 4,
  },
  factLabel: {
    color: "#64748B",
    fontSize: 11,
    fontFamily: "Figtree-Medium",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  factValue: {
    color: "#F1F5F9",
    fontSize: 15,
    fontFamily: "Figtree-Medium",
  },
  factValueMultiline: {
    lineHeight: 22,
  },
  editCta: {
    marginTop: 4,
  },
  logAgain: {
    marginTop: 12,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.3)",
    backgroundColor: "rgba(16, 185, 129, 0.08)",
    paddingHorizontal: 16,
  },
  logAgainText: {
    fontSize: 15,
    fontWeight: "400",
    color: "#A7F3D0",
  },
  editRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  editLabel: {
    color: "#020617",
    fontSize: 16,
    fontFamily: "Figtree-SemiBold",
    fontWeight: "600",
  },
  centered: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    gap: 8,
  },
  mutedTitle: {
    color: "#F1F5F9",
    fontSize: 18,
    fontFamily: "Figtree-SemiBold",
    textAlign: "center",
  },
  mutedBody: {
    color: "#64748B",
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    textAlign: "center",
    lineHeight: 20,
  },
});
