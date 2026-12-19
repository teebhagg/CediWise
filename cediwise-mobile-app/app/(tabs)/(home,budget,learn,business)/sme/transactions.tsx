import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { PullRefreshControl } from "@/components/common/PullRefresh";
import { RefreshStatus } from "@/components/common/RefreshStatus";
import { useAutoSyncOnFocus } from "@/hooks/useAutoSyncOnFocus";
/**
 * SME Ledger - Transaction List
 * Filtering, date range, CSV export, and AI actions grounded in the business context.
 */

import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { NativeDateSelection } from "@/components/common/NativeDateSelection";
import { Card } from "@/components/Card";
import { CediCalendarPickerModal } from "@/components/CediCalendarPickerModal";
import { SmeAddMenu } from "@/components/features/sme/SmeAddMenu";
import { SegmentedControl, type SegmentOption } from "@/components/common/SegmentedControl";
import { Pressable } from "@/components/PlatformPressable";
import {
  type DatePreset,
  SME_TRANSACTION_SORT_DEFAULT,
  type SMETransactionSortId,
  useSMETransactionFilters,
} from "@/hooks/useSMETransactionFilters";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { useSmeTaskSuggestion } from "@/hooks/useSmeTaskSuggestion";
import { SuggestionStrip } from "@/components/common/SuggestionStrip";
import { suggestionButtonLabel } from "@/utils/smeSuggestionCopy";
import { suggestionRouteParams } from "@/utils/smeSuggestionPrefill";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import type { PaymentMethod, SMETransaction } from "@/types/sme";
import { PAYMENT_METHOD_LABELS } from "@/types/sme";
import { exportSMETransactionsCSV } from "@/utils/smeExport";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { getStandardHeaderBodyOffsetTop, getStandardHeaderWithBottomBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { waitWhile } from "@/utils/waitWhile";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { InputGroup } from "heroui-native";
import {
  ArrowDownRight,
  ArrowDownWideNarrow,
  ArrowUpRight,
  ArrowUpWideNarrow,
  Banknote,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  Calendar as CalendarIcon,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  CreditCard,
  FileText,
  LayoutGrid,
  ListFilter,
  PencilLine,
  Search,
  Share2,
  Smartphone,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react-native";
import moment, { type Moment } from "moment";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

const ICON_MUTED = "#64748B";
const ICON_ACTIVE = "#6EE7B7";

const PAYMENT_METHOD_ORDER: PaymentMethod[] = [
  "cash",
  "momo",
  "bank",
  "card",
  "cheque",
  "other",
];

const PAYMENT_METHOD_ICONS: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  momo: Smartphone,
  bank: Building2,
  card: CreditCard,
  cheque: FileText,
  other: Wallet,
};

const SME_SORT_OPTIONS: {
  id: SMETransactionSortId;
  label: string;
  Icon: LucideIcon;
}[] = [
  { id: "date_desc", label: "Newest first", Icon: ArrowDownWideNarrow },
  { id: "date_asc", label: "Oldest first", Icon: ArrowUpWideNarrow },
  { id: "amount_desc", label: "Highest amount", Icon: TrendingDown },
  { id: "amount_asc", label: "Lowest amount", Icon: TrendingUp },
];

function sortChipLabel(id: SMETransactionSortId): string {
  return SME_SORT_OPTIONS.find((o) => o.id === id)?.label ?? "Sort";
}

const DATE_PRESET_META: {
  key: DatePreset | "custom";
  label: string;
  Icon: LucideIcon;
}[] = [
  { key: "all", label: "Any time", Icon: CalendarIcon },
  { key: "today", label: "Today", Icon: CalendarCheck2 },
  { key: "week", label: "This week", Icon: CalendarRange },
  { key: "month", label: "Month (so far)", Icon: CalendarDays },
  { key: "last_month", label: "Last month", Icon: CalendarClock },
  { key: "custom", label: "Custom range…", Icon: PencilLine },
];

function dateChipLabel(
  preset: DatePreset,
  dateFrom: string | null,
  dateTo: string | null,
): string {
  switch (preset) {
    case "all":
      return "Any time";
    case "today":
      return "Today";
    case "week":
      return "This week";
    case "month":
      return "Month (so far)";
    case "last_month":
      return "Last month";
    case "custom":
      if (dateFrom && dateTo) {
        const a = moment(dateFrom, "YYYY-MM-DD").format("D MMM");
        const b = moment(dateTo, "YYYY-MM-DD").format("D MMM yy");
        return `${a} – ${b}`;
      }
      return "Custom";
    default:
      return "Date";
  }
}

/** Filter chip: solid emerald when a value is set, quiet outline when it is the default. */
function FilterChip({
  Icon,
  label,
  active,
  onPress,
  accessibilityLabel,
}: {
  Icon: LucideIcon;
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      style={[styles.chip, active ? styles.chipOn : styles.chipOff]}
    >
      <Icon size={15} color={active ? "#6EE7B7" : "#94A3B8"} strokeWidth={2.2} />
      <Text style={[styles.chipText, active ? styles.chipTextOn : styles.chipTextOff]} numberOfLines={1}>
        {label}
      </Text>
      <ChevronDown size={14} color={active ? "#6EE7B7" : "#64748B"} strokeWidth={2.2} />
    </Pressable>
  );
}

const TX_HEADER_SIDE_WIDTH = 128;
const TASK_STRIP_HEIGHT = 64;

export default function TransactionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sme = useSmeLedger();
  const { transactions, categories, profile, hydrate } = sme;
  useAutoSyncOnFocus(() => hydrate());

  const filters = useSMETransactionFilters(transactions, categories);
  const taskTypeFilter = filters.filterType === "all" ? undefined : filters.filterType;
  const { pattern: taskPattern, dismiss: taskDismiss } = useSmeTaskSuggestion({ type: taskTypeFilter });
  const filteredTransactions = filters.filteredTransactions;

  const [refreshing, setRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [dateModalStep, setDateModalStep] = useState<
    "presets" | "from" | "to"
  >("presets");
  const [draftRangeDate, setDraftRangeDate] = useState<string | null>(null);
  const [pendingRangeFrom, setPendingRangeFrom] = useState<string | null>(null);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await hydrate();
    } finally {
      await waitWhile(() => useSMELedgerStore.getState().isLoading, {
        timeoutMs: 6_000,
        intervalMs: 48,
      });
      const elapsed = Date.now() - start;
      if (elapsed < 300) {
        await new Promise<void>((r) => setTimeout(r, 300 - elapsed));
      }
      setRefreshing(false);
    }
  }, [hydrate]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const calendarBoundsWide = useMemo(() => {
    const minDate = moment("1990-01-01", "YYYY-MM-DD").startOf("day");
    const maxDate = moment().endOf("day");
    return { minDate, maxDate };
  }, []);

  const selectedMomentPreset = useMemo((): Moment => {
    const raw = draftRangeDate ?? moment().format("YYYY-MM-DD");
    const m = moment(raw, "YYYY-MM-DD", true);
    return m.isValid() ? m : moment().startOf("day");
  }, [draftRangeDate]);

  const calendarBoundsToStep = useMemo(() => {
    const minDate = pendingRangeFrom
      ? moment(pendingRangeFrom, "YYYY-MM-DD").startOf("day")
      : calendarBoundsWide.minDate;
    return { minDate, maxDate: calendarBoundsWide.maxDate };
  }, [calendarBoundsWide, pendingRangeFrom]);

  const resetDateModal = useCallback(() => {
    setDateModalStep("presets");
    setDraftRangeDate(null);
    setPendingRangeFrom(null);
  }, []);

  const closeDateModal = useCallback(() => {
    setDateModalVisible(false);
    resetDateModal();
  }, [resetDateModal]);

  const handlePresetPick = useCallback(
    (p: DatePreset) => {
      if (p === "custom") {
        setDateModalStep("from");
        setDraftRangeDate(moment().format("YYYY-MM-DD"));
        setPendingRangeFrom(null);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        return;
      }
      filters.setDatePreset(p);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      closeDateModal();
    },
    [closeDateModal, filters],
  );

  const handleCalendarDraftChange = useCallback((date: Moment) => {
    setDraftRangeDate(date.format("YYYY-MM-DD"));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const goNextFromStep = useCallback(() => {
    const d = draftRangeDate ?? moment().format("YYYY-MM-DD");
    setPendingRangeFrom(d);
    setDateModalStep("to");
    setDraftRangeDate(
      moment(d, "YYYY-MM-DD").isAfter(moment())
        ? moment().format("YYYY-MM-DD")
        : d,
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [draftRangeDate]);

  const confirmToStep = useCallback(() => {
    const end = draftRangeDate ?? moment().format("YYYY-MM-DD");
    const start = pendingRangeFrom ?? end;
    filters.applyCustomRange(start, end);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    closeDateModal();
  }, [draftRangeDate, pendingRangeFrom, filters, closeDateModal]);

  const backFromToStep = useCallback(() => {
    setDateModalStep("from");
    if (pendingRangeFrom) {
      setDraftRangeDate(pendingRangeFrom);
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [pendingRangeFrom]);

  const closeFilterModal = useCallback(() => {
    setFilterModalVisible(false);
  }, []);

  const openFiltersSheet = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFilterModalVisible(true);
  }, []);

  const handleFilterSheetDatePreset = useCallback(
    (p: DatePreset) => {
      if (p === "custom") {
        setFilterModalVisible(false);
        setTimeout(() => {
          // Allow filter modal close animation to complete before opening date modal
          resetDateModal();
          setDateModalStep("from");
          setDraftRangeDate(moment().format("YYYY-MM-DD"));
          setPendingRangeFrom(null);
          setDateModalVisible(true);
        }, 320);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        return;
      }
      filters.setDatePreset(p);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [filters, resetDateModal],
  );

  const csvFilterSummaryLines = useMemo(() => {
    const typeLabel =
      filters.filterType === "all"
        ? "All"
        : filters.filterType === "income"
          ? "Income (sales)"
          : "Expenses";
    const paymentLabel = filters.selectedPaymentMethod
      ? PAYMENT_METHOD_LABELS[filters.selectedPaymentMethod]
      : "All methods";
    const searchLabel = filters.searchQuery.trim()
      ? filters.searchQuery.trim()
      : "None";
    return [
      `Transaction type: ${typeLabel}`,
      `Date range: ${dateChipLabel(filters.datePreset, filters.dateFrom, filters.dateTo)}`,
      `Category: ${filters.selectedCategory ?? "All categories"}`,
      `Payment method: ${paymentLabel}`,
      `Search text: ${searchLabel}`,
      `Sort order: ${sortChipLabel(filters.sortBy)}`,
    ];
  }, [
    filters.filterType,
    filters.datePreset,
    filters.dateFrom,
    filters.dateTo,
    filters.selectedCategory,
    filters.selectedPaymentMethod,
    filters.searchQuery,
    filters.sortBy,
  ]);

  const onExportCsv = useCallback(async () => {
    if (filteredTransactions.length === 0 || isExporting) return;
    setIsExporting(true);
    const name = profile?.businessName?.trim() || "Business";
    try {
      await exportSMETransactionsCSV(
        filteredTransactions,
        name,
        csvFilterSummaryLines,
        transactions.length,
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : "Could not prepare the CSV file. Please try again.";
      Alert.alert("Export failed", msg);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsExporting(false);
    }
  }, [filteredTransactions, transactions.length, profile?.businessName, csvFilterSummaryLines, isExporting]);

  const formatGHS = useCallback(
    (amount: number) =>
      `GH₵ ${amount.toLocaleString("en-GH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    [],
  );

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const renderTransaction = useCallback(
    ({ item }: { item: SMETransaction }) => (
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/sme/transaction/[id]",
            params: { id: item.id },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={`${item.type === "income" ? "Income" : "Expense"}: ${item.description}, ${formatGHS(item.amount)}, ${item.category}, ${formatDate(item.transactionDate)}. View transaction details.`}
      >
        <Card style={styles.txCard} className="flex-row items-center gap-3">
          <View
            className={`w-11 h-11 rounded-2xl items-center justify-center ${item.type === "income"
              ? "bg-emerald-500/10"
              : "bg-rose-500/10"
              }`}
          >
            {item.type === "income" ? (
              <ArrowUpRight color="#10B981" size={20} />
            ) : (
              <ArrowDownRight color="#EF4444" size={20} />
            )}
          </View>

          <View className="flex-1">
            <Text
              className="text-white font-semibold text-sm"
              numberOfLines={1}
            >
              {item.description}
            </Text>
            <View className="flex-row items-center gap-1.5 mt-0.5">
              <Text className="text-slate-500 text-[11px] font-medium uppercase tracking-wider">
                {item.category}
              </Text>
              <Text className="text-slate-700 text-[11px]">•</Text>
              <Text className="text-slate-500 text-[11px] font-medium">
                {formatDate(item.transactionDate)}
              </Text>
            </View>
          </View>

          <View className="items-end">
            <Text
              className={`font-bold text-base ${item.type === "income" ? "text-emerald-400" : "text-rose-400"
                }`}
            >
              {item.type === "income" ? "+" : "-"}
              {formatGHS(item.amount)}
            </Text>
            {item.vatApplicable && item.vatAmount > 0 && (
              <Text className="text-amber-500/80 text-[10px] font-bold mt-0.5 uppercase tracking-tighter">
                VAT: {formatGHS(item.vatAmount)}
              </Text>
            )}
          </View>
        </Card>
      </Pressable>
    ),
    [formatGHS, router],
  );

  const presetChipsRow = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        gap: 8,
        paddingVertical: 4,
      }}
    >
      {(
        [
          ["all", "Any time"],
          ["today", "Today"],
          ["week", "This week"],
          ["month", "Month (so far)"],
          ["last_month", "Last month"],
        ] as const
      ).map(([key, label]) => (
        <Pressable
          key={key}
          onPress={() => {
            if (key === "all") {
              filters.setDatePreset("all");
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              closeDateModal();
              return;
            }
            handlePresetPick(key);
          }}
          className="px-4 py-2 rounded-full border bg-white/5 border-white/10"
        >
          <Text className="text-xs font-semibold text-slate-300">{label}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => handlePresetPick("custom")}
        className="px-4 py-2 rounded-full border border-emerald-500/35 bg-emerald-500/10"
      >
        <Text className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
          Custom…
        </Text>
      </Pressable>
    </ScrollView>
  );

  const dateModalFooter =
    dateModalStep === "presets" ? null : dateModalStep === "from" ? (
      <View style={modalFooter.row}>
        <Pressable style={modalFooter.btnGhost} onPress={closeDateModal}>
          <Text style={modalFooter.btnGhostText}>Cancel</Text>
        </Pressable>
        <Pressable style={modalFooter.btnSolid} onPress={goNextFromStep}>
          <Text style={modalFooter.btnSolidText}>Next</Text>
        </Pressable>
      </View>
    ) : (
      <View style={modalFooter.row}>
        <Pressable style={modalFooter.btnGhost} onPress={backFromToStep}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <ChevronLeft color="#CBD5F5" size={18} />
            <Text style={modalFooter.btnGhostText}>Back</Text>
          </View>
        </Pressable>
        <Pressable style={modalFooter.btnSolid} onPress={confirmToStep}>
          <Text style={modalFooter.btnSolidText}>Confirm</Text>
        </Pressable>
      </View>
    );

  const dateModalTitle =
    dateModalStep === "presets"
      ? "Date range"
      : dateModalStep === "from"
        ? "From date"
        : "To date";

  const dateModalSubtitle =
    dateModalStep === "presets"
      ? "Choose a preset or pick a custom range."
      : dateModalStep === "from"
        ? "Transactions on or after this day."
        : "Transactions on or before this day.";

  const renderFilterSheetBody = () => (
    <ScrollView
      style={filterSheet.scroll}
      contentContainerStyle={filterSheet.scrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text style={[filterSheet.sectionLabel, { marginTop: 6 }]}>
        Sort
      </Text>
      <View style={filterSheet.pillRowWrap}>
        {SME_SORT_OPTIONS.map((opt) => {
          const on = filters.sortBy === opt.id;
          const Icon = opt.Icon;
          return (
            <Pressable
              key={opt.id}
              onPress={() => {
                filters.setSortBy(opt.id);
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={[
                filterSheet.selectorPill,
                on && filterSheet.selectorPillSelected,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Icon size={18} color={on ? ICON_ACTIVE : ICON_MUTED} strokeWidth={2.2} />
              <Text
                style={[
                  filterSheet.selectorPillLabel,
                  on && filterSheet.selectorPillLabelSelected,
                ]}
              >
                {opt.label}
              </Text>
              {on ? <Check color={ICON_ACTIVE} size={17} strokeWidth={2.5} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Text style={filterSheet.sectionLabel}>Transaction type</Text>
      <View style={filterSheet.pillRowWrap}>
        {(
          [
            ["all", "All", LayoutGrid] as const,
            ["income", "Sales", ArrowUpRight] as const,
            ["expense", "Expenses", ArrowDownRight] as const,
          ] as const
        ).map(([value, label, Icon]) => {
          const on = filters.filterType === value;
          const iconColor =
            on && value === "income"
              ? "#34D399"
              : on && value === "expense"
                ? "#FB7185"
                : on
                  ? ICON_ACTIVE
                  : ICON_MUTED;
          return (
            <Pressable
              key={value}
              onPress={() => {
                filters.setFilterType(value);
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={[
                filterSheet.selectorPill,
                on && filterSheet.selectorPillSelected,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Icon size={18} color={iconColor} strokeWidth={2.2} />
              <Text
                style={[
                  filterSheet.selectorPillLabel,
                  on && filterSheet.selectorPillLabelSelected,
                ]}
              >
                {label}
              </Text>
              {on ? <Check color={ICON_ACTIVE} size={17} strokeWidth={2.5} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Text style={filterSheet.sectionLabel}>Date range</Text>
      <View style={filterSheet.pillRowWrap}>
        {DATE_PRESET_META.map(({ key, label, Icon }) => {
          const on =
            key === "custom"
              ? filters.datePreset === "custom"
              : filters.datePreset === key;
          return (
            <Pressable
              key={key}
              onPress={() => handleFilterSheetDatePreset(key as DatePreset)}
              style={[
                filterSheet.selectorPill,
                on && filterSheet.selectorPillSelected,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Icon size={18} color={on ? ICON_ACTIVE : ICON_MUTED} strokeWidth={2.2} />
              <Text
                style={[
                  filterSheet.selectorPillLabel,
                  on && filterSheet.selectorPillLabelSelected,
                ]}
              >
                {label}
              </Text>
              {on ? <Check color={ICON_ACTIVE} size={17} strokeWidth={2.5} /> : null}
            </Pressable>
          );
        })}
      </View>

      {filters.filterType !== "all" && filters.availableCategories.length > 0 ? (
        <>
          <Text style={filterSheet.sectionLabel}>Category</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={filterSheet.chipsRow}
          >
            {filters.availableCategories.map((cat) => {
              const on = filters.selectedCategory === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => {
                    filters.setSelectedCategory(on ? null : cat);
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                  style={[filterSheet.chip, on ? filterSheet.chipOn : filterSheet.chipOff]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Tag size={16} color={on ? ICON_ACTIVE : ICON_MUTED} strokeWidth={2.2} />
                  <Text
                    style={[
                      filterSheet.chipText,
                      on ? filterSheet.chipTextOn : filterSheet.chipTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    {cat}
                  </Text>
                  {on ? <Check color={ICON_ACTIVE} size={16} strokeWidth={2.5} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      <Text style={filterSheet.sectionLabel}>Payment method</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={filterSheet.chipsRow}
      >
        {PAYMENT_METHOD_ORDER.map((m) => {
          const on = filters.selectedPaymentMethod === m;
          const G = PAYMENT_METHOD_ICONS[m];
          return (
            <Pressable
              key={m}
              onPress={() => {
                filters.setSelectedPaymentMethod(on ? null : m);
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={[filterSheet.chip, on ? filterSheet.chipOn : filterSheet.chipOff]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <G size={16} color={on ? ICON_ACTIVE : ICON_MUTED} strokeWidth={2.2} />
              <Text
                style={[
                  filterSheet.chipText,
                  on ? filterSheet.chipTextOn : filterSheet.chipTextOff,
                ]}
                numberOfLines={1}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </Text>
              {on ? <Check color={ICON_ACTIVE} size={16} strokeWidth={2.5} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        style={filterSheet.clearAll}
        onPress={() => {
          filters.clearAllFilters();
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
        accessibilityRole="button"
        accessibilityLabel="Clear all filters and reset sort"
      >
        <Trash2 color="#FCA5A5" size={18} strokeWidth={2.2} />
        <Text style={filterSheet.clearAllText}>Clear all</Text>
      </Pressable>
    </ScrollView>
  );

  const typeOptions: SegmentOption<"all" | "income" | "expense">[] = [
    { value: "all", label: "All", Icon: LayoutGrid },
    { value: "income", label: "Sales", Icon: ArrowUpRight },
    { value: "expense", label: "Expenses", Icon: ArrowDownRight },
  ];

  const categoryActive = filters.selectedCategory !== null;
  const paymentActive = filters.selectedPaymentMethod !== null;
  const dateActive = filters.datePreset !== "all";
  const sortActive = filters.sortBy !== SME_TRANSACTION_SORT_DEFAULT;

  const listHeader = (
    <View style={styles.listHeader}>
      <InputGroup className="bg-slate-900/40 border-slate-700 h-[48px] rounded-[14px]">
        <InputGroup.Prefix className="pl-3">
          <Search color="#64748b" size={18} />
        </InputGroup.Prefix>
        <InputGroup.Input
          value={filters.searchQuery}
          onChangeText={filters.setSearchQuery}
          placeholder="Search transactions..."
          placeholderTextColor="rgba(148, 163, 184, 0.4)"
          className="flex-1 text-white text-sm"
          style={{ fontSize: 14, lineHeight: 18 }}
          // @ts-ignore
          showSoftInputOnFocus={true}
        />
        {filters.searchQuery.length > 0 && (
          <InputGroup.Suffix className="pr-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear transaction search"
              onPress={() => filters.setSearchQuery("")}
              hitSlop={10}
            >
              <X color="#64748b" size={16} />
            </Pressable>
          </InputGroup.Suffix>
        )}
      </InputGroup>

      <SegmentedControl
        accessibilityLabel="Transaction type"
        options={typeOptions}
        value={filters.filterType}
        onChange={filters.setFilterType}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        <FilterChip
          Icon={CalendarIcon}
          label={dateChipLabel(filters.datePreset, filters.dateFrom, filters.dateTo)}
          active={dateActive}
          onPress={openFiltersSheet}
          accessibilityLabel="Filter by date range"
        />
        <FilterChip
          Icon={Tag}
          label={filters.selectedCategory ?? "All categories"}
          active={categoryActive}
          onPress={openFiltersSheet}
          accessibilityLabel="Filter by category"
        />
        <FilterChip
          Icon={Wallet}
          label={filters.selectedPaymentMethod ? PAYMENT_METHOD_LABELS[filters.selectedPaymentMethod] : "All methods"}
          active={paymentActive}
          onPress={openFiltersSheet}
          accessibilityLabel="Filter by payment method"
        />
        <FilterChip
          Icon={SME_SORT_OPTIONS.find((o) => o.id === filters.sortBy)?.Icon ?? ListFilter}
          label={sortChipLabel(filters.sortBy)}
          active={sortActive}
          onPress={openFiltersSheet}
          accessibilityLabel="Change sort order"
        />
        {filters.activeFilterCount > 0 ? (
          <Pressable
            onPress={filters.clearAllFilters}
            accessibilityRole="button"
            accessibilityLabel="Clear all transaction filters"
            style={styles.clearChip}
          >
            <X size={14} color="#FCA5A5" strokeWidth={2.4} />
            <Text style={styles.clearChipText}>Clear</Text>
          </Pressable>
        ) : null}
      </ScrollView>

    </View>
  );

  return (
    <View style={styles.container}>
      {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "Transactions",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
          <Pressable
            key="filters"
            accessibilityRole="button"
            accessibilityLabel="Filters and sort"
            accessibilityHint="Transaction type, date range, category, payment method, and sort order"
            hitSlop={8}
            onPress={openFiltersSheet}
            style={styles.headerAction}
          >
            <ListFilter
              color={filters.activeFilterCount > 0 ? ICON_ACTIVE : "#94A3B8"}
              size={20}
            />
          </Pressable>,
          <SmeAddMenu
            key="add"
            onAddEntries={() => router.push("/sme/batch-transaction")}
            onPasteMomo={() => router.push("/sme/import-momo-text")}
            onScanReceipt={() => router.push("/sme/scan-receipt")}
          />]}</View>
        ),
      }} /> : <StandardHeader
        title="Transactions"
        centered
        centeredSideWidth={TX_HEADER_SIDE_WIDTH}
        leading={<BackButton />}
        bottom={
          taskPattern ? (
            <View style={styles.headerStrip}>
              <SuggestionStrip
                title={taskPattern.description}
                subtitle={`${taskPattern.count}× in ${taskPattern.windowDays} days · about ${formatGHS(taskPattern.medianAmount)} each`}
                actionLabel={suggestionButtonLabel(taskPattern)}
                onAct={() => router.push({ pathname: "/sme/batch-transaction", params: suggestionRouteParams(taskPattern) })}
                onDismiss={taskDismiss}
              />
            </View>
          ) : undefined
        }
        bottomHeight={taskPattern ? TASK_STRIP_HEIGHT : undefined}
        actions={[
          <Pressable
            key="filters"
            accessibilityRole="button"
            accessibilityLabel="Filters and sort"
            accessibilityHint="Transaction type, date range, category, payment method, and sort order"
            hitSlop={8}
            onPress={openFiltersSheet}
            style={styles.headerAction}
          >
            <ListFilter
              color={filters.activeFilterCount > 0 ? ICON_ACTIVE : "#94A3B8"}
              size={20}
            />
          </Pressable>,
          <SmeAddMenu
            key="add"
            onAddEntries={() => router.push("/sme/batch-transaction")}
            onPasteMomo={() => router.push("/sme/import-momo-text")}
            onScanReceipt={() => router.push("/sme/scan-receipt")}
          />,
        ]}
      />}
      {usesIOS26NativeHeader() && taskPattern ? (
        <View style={[styles.headerStrip, { paddingTop: getStandardHeaderBodyOffsetTop(insets.top) }]}>
          <SuggestionStrip
            title={taskPattern.description}
            subtitle={`${taskPattern.count}× in ${taskPattern.windowDays} days · about ${formatGHS(taskPattern.medianAmount)} each`}
            actionLabel={suggestionButtonLabel(taskPattern)}
            onAct={() => router.push({ pathname: "/sme/batch-transaction", params: suggestionRouteParams(taskPattern) })}
            onDismiss={taskDismiss}
          />
        </View>
      ) : null}

      <RefreshStatus refreshing={refreshing} />
      <FlatList
        data={filteredTransactions}
        keyExtractor={(item) => item.id}
        renderItem={renderTransaction}
        contentContainerStyle={{
          paddingTop: usesIOS26NativeHeader() ? (taskPattern ? 12 : getStandardHeaderBodyOffsetTop(insets.top)) : getStandardHeaderWithBottomBodyOffsetTop(insets.top, { bottomHeight: taskPattern ? TASK_STRIP_HEIGHT : 0 }),
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 120,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <PullRefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View className="items-center justify-center pt-16 gap-4 px-4" accessibilityLiveRegion="polite">
            <View className="w-20 h-20 rounded-full bg-white/5 items-center justify-center">
              <CalendarIcon color="#334155" size={40} />
            </View>
            <View className="items-center gap-2">
              <Text className="text-slate-400 font-bold text-lg text-center">
                {sme.isLoading ? "Loading transactions" : sme.error ? "Could not load transactions" : "No transactions found"}
              </Text>
              {sme.error ? (
                <Text accessibilityRole="alert" className="text-rose-300 text-sm text-center">{sme.error}</Text>
              ) : filters.activeFilterCount > 0 ? (
                <Text className="text-slate-500 text-sm text-center">
                  {filters.activeFilterCount} filter
                  {filters.activeFilterCount !== 1 ? "s" : ""} applied. Try clearing them.
                </Text>
              ) : (
                <Text className="text-slate-600 text-sm text-center px-6">
                  Try adjusting your search or add your first business transaction.
                </Text>
              )}
            </View>
          </View>
        }
      />

      {filteredTransactions.length > 0 ? (
        <View style={[styles.exportFooter, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isExporting ? "Preparing CSV export" : "Export filtered transactions as CSV"}
            accessibilityState={{ disabled: isExporting, busy: isExporting }}
            accessibilityLiveRegion="polite"
            disabled={isExporting}
            onPress={() => void onExportCsv()}
            style={[styles.exportButton, isExporting && styles.exportButtonBusy]}
          >
            <Share2 color="#020617" size={18} strokeWidth={2.2} />
            <Text style={styles.exportButtonText}>{isExporting ? "Preparing CSV…" : "Export CSV"}</Text>
          </Pressable>
        </View>
      ) : null}

      {Platform.OS === "ios" ? (
        <CustomBottomSheet
          title="Filters & sort"
          isOpen={filterModalVisible}
          onOpenChange={(open) => open ? setFilterModalVisible(true) : closeFilterModal()}
          closeAccessibilityLabel="Done"
          scrollable={false}
        >
          {renderFilterSheetBody()}
        </CustomBottomSheet>
      ) : (
        <Modal
          visible={filterModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={closeFilterModal}
        >
          <SafeAreaView
            style={filterSheet.safe}
            edges={["top", "left", "right"]}
          >
            <View style={filterSheet.headerRow}>
              <Text style={filterSheet.headerTitle}>Filters & sort</Text>
              <Pressable
                onPress={closeFilterModal}
                style={filterSheet.doneBtn}
                accessibilityRole="button"
                accessibilityLabel="Done"
              >
                <Text style={filterSheet.doneBtnText}>Done</Text>
              </Pressable>
            </View>
            {renderFilterSheetBody()}
            <SafeAreaView edges={["bottom"]} style={filterSheet.bottomSafe} />
          </SafeAreaView>
        </Modal>
      )}

      <CediCalendarPickerModal
        visible={dateModalVisible}
        onRequestClose={closeDateModal}
        title={dateModalTitle}
        subtitle={dateModalSubtitle}
        footer={
          dateModalStep === "presets" ? (
            <Pressable style={modalFooter.singleCancel} onPress={closeDateModal}>
              <Text style={modalFooter.btnGhostText}>Cancel</Text>
            </Pressable>
          ) : (
            dateModalFooter
          )
        }
      >
        {dateModalStep === "presets" ? (
          <View>{presetChipsRow}</View>
        ) : (
          <NativeDateSelection
            value={selectedMomentPreset.toDate()}
            onChange={(date) => handleCalendarDraftChange(moment(date))}
            minimumDate={
              (dateModalStep === "to"
                ? calendarBoundsToStep.minDate
                : calendarBoundsWide.minDate
              ).toDate()
            }
            maximumDate={
              (dateModalStep === "to"
                ? calendarBoundsToStep.maxDate
                : calendarBoundsWide.maxDate
              ).toDate()
            }
          />
        )}
      </CediCalendarPickerModal>
    </View>
  );
}

const filterSheet = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#020617",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(148, 163, 184, 0.22)",
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#F8FAFC",
    letterSpacing: -0.35,
  },
  doneBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: "center",
  },
  doneBtnText: {
    fontSize: 17,
    fontWeight: "600",
    color: "#6EE7B7",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 1.3,
    marginTop: 22,
    marginBottom: 10,
  },
  pillRowWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 6,
  },
  selectorPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.22)",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },
  selectorPillSelected: {
    borderColor: "rgba(52, 211, 153, 0.45)",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
  },
  selectorPillLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#94A3B8",
    flexShrink: 1,
  },
  selectorPillLabelSelected: {
    color: "#F1F5F9",
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    gap: 8,
    paddingVertical: 4,
    marginBottom: 6,
    alignItems: "center",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: "center",
  },
  chipOff: {
    borderColor: "rgba(148, 163, 184, 0.22)",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  chipOn: {
    borderColor: "rgba(52, 211, 153, 0.45)",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    maxWidth: 140,
  },
  chipTextOff: {
    color: "#94A3B8",
  },
  chipTextOn: {
    color: "#6EE7B7",
  },
  clearAll: {
    marginTop: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.35)",
    backgroundColor: "rgba(248, 113, 113, 0.08)",
  },
  clearAllText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FCA5A5",
  },
  bottomSafe: {
    backgroundColor: "#020617",
  },
});

const modalFooter = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  btnGhost: {
    backgroundColor: "rgba(148, 163, 184, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.25)",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignItems: "center",
    flex: 1,
  },
  btnSolid: {
    backgroundColor: "rgba(16, 185, 129, 0.2)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.35)",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignItems: "center",
    flex: 1,
  },
  btnGhostText: {
    color: "#E2E8F0",
    fontSize: 15,
    fontWeight: "600",
  },
  btnSolidText: {
    color: "#6EE7B7",
    fontSize: 15,
    fontWeight: "700",
  },
  singleCancel: {
    alignSelf: "center",
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  headerAction: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  listHeader: {
    gap: 14,
    marginBottom: 6,
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 4,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 40,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipOn: {
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    borderColor: "rgba(52, 211, 153, 0.55)",
  },
  chipOff: {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderColor: "rgba(148, 163, 184, 0.18)",
  },
  chipText: {
    fontSize: 13,
    fontWeight: "400",
    maxWidth: 150,
  },
  chipTextOn: {
    color: "#A7F3D0",
  },
  chipTextOff: {
    color: "#CBD5E1",
  },
  clearChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.35)",
    backgroundColor: "rgba(248, 113, 113, 0.08)",
  },
  clearChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FCA5A5",
  },
  headerStrip: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 6,
  },
  txCard: {
    padding: 16,
    borderRadius: 24,
  },
  exportFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
  },
  exportButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: 999,
    backgroundColor: "#10B981",
  },
  exportButtonBusy: {
    opacity: 0.6,
  },
  exportButtonText: {
    fontSize: 16,
    fontWeight: "400",
    color: "#020617",
  },
});
