import { getCachedChat, loadStoredChat, saveChat } from "@/utils/aiChatCache";
import { AIActionCard } from "@/components/features/ai/AIActionCard";
import { AIChatHistorySheet } from "@/components/features/ai/AIChatHistorySheet";
import { ChatMessageActionSheet } from "@/components/features/ai/ChatMessageActionSheet";
import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import {
  QuickPrompts,
  SuggestionChips,
} from "@/components/features/ai/QuickPrompts";
import {
  BudgetChatV1,
  CHAT_V1_LAYOUT_ANIMATION,
  type BudgetGiftedMessage,
} from "@/components/templates/chat-v1/budget-chat-v1";
import { chatTheme } from "@/constants/chatTheme";
import { useAuth } from "@/contexts/AuthContext";
import {
  fetchChatHistory,
  fetchChatUsage,
  resolveCategoryByAiName,
  sendAiChatTurn,
} from "@/hooks/aiChatTransport";
import {
  AI_CHAT_ASSISTANT_ID,
  AI_CHAT_USER_ID,
} from "@/types/ai";

import { useAIChatShellStore } from "@/stores/aiChatShellStore";
import type { BudgetBucket, BudgetCategory, Debt } from "@/types/budget";
import { analytics } from "@/utils/analytics";
import { getStoredAuthData, refreshStoredSession } from "@/utils/auth";
import { supabase, supabasePublicKey } from "@/utils/supabase";
import { uuidv4 } from "@/utils/uuid";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import {
  Alert,
  LayoutAnimation,
  Platform,
  Share,
  View,
  Text,
  type ViewStyle,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Pressable } from "@/components/PlatformPressable";
import { Clock, Plus } from "lucide-react-native";
import { StyleSheet } from "react-native";
import {
  Bubble,
  GiftedChat,
  type BubbleProps,
  type IMessage,
} from "react-native-gifted-chat";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const USER_ID = AI_CHAT_USER_ID;
const AI_ID = AI_CHAT_ASSISTANT_ID;
/** Same side width and action style as the expenses header, so the two screens match. */
const CHAT_HEADER_SIDE_WIDTH = 128;
const chatHeaderStyles = StyleSheet.create({
  actionTrigger: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});

const FAB_AVATAR = require("@/assets/images/my-notion-face-transparent.png");

const userBubbleShadow = Platform.select<ViewStyle>({
  ios: {
    shadowColor: "#10b981",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 14,
  },
  android: { elevation: 8 },
});

function parseOccurredAt(iso?: string): Date {
  const t = Date.parse(String(iso ?? ""));
  return Number.isFinite(t) ? new Date(t) : new Date();
}

export interface AIUnifiedChatPanelProps {
  userId: string | null | undefined;
  timezone: string;
  categories: BudgetCategory[];
  activeCycleId: string | null;
  healthScore?: { score: number } | null;
  contextType?: "budget" | "debt" | "sme";
  // Budget Actions
  addTransaction: (params: {
    bucket: BudgetBucket;
    categoryId?: string | null;
    amount: number;
    note?: string;
    occurredAt?: Date;
  }) => Promise<{ wouldExceedNeeds?: boolean } | void>;
  updateCategoryLimit: (id: string, limit: number) => Promise<void>;
  addCategory: (params: { name: string; bucket: BudgetBucket; limitAmount: number }) => Promise<void>;
  updateCycleAllocation: (
    id: string,
    alloc: { needsPct: number; wantsPct: number; savingsPct: number },
    opts: { reallocationReason: string },
  ) => Promise<void>;
  // Debt Actions
  recordDebtPayment?: (debtId: string, amount: number) => Promise<void>;
  createDebt?: (params: any) => Promise<void>;
  debts?: Debt[];
  debtToIncomeRatio?: number;

  onClose: () => void;
  initialMessage?: string;
  initialDraft?: string;
}

export function AIUnifiedChatPanel(props: AIUnifiedChatPanelProps) {
  const {
    userId,
    timezone,
    categories,
    activeCycleId,
    healthScore,
    addTransaction,
    updateCategoryLimit,
    addCategory,
    updateCycleAllocation,
    recordDebtPayment,
    debts,
    debtToIncomeRatio,
    onClose,
    initialMessage,
    initialDraft,
    contextType = "budget",
  } = props;

  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const abortRef = useRef<AbortController | null>(null);

  const budgetSessionId = useAIChatShellStore((s) => s.sessionId);
  const smeSessionId = useAIChatShellStore((s) => s.smeSessionId);
  const smeSessionIds = useAIChatShellStore((s) => s.smeSessionIds);
  // SME and budget chats keep separate conversations.
  const sessionId = contextType === "sme" ? smeSessionId : budgetSessionId;
  const remainingChats = useAIChatShellStore((s) => s.remainingChats);
  const chatLimit = useAIChatShellStore((s) => s.chatLimit);
  const setUsageMeta = useAIChatShellStore((s) => s.setUsageMeta);
  const resetSession = useAIChatShellStore((s) => s.resetSession);
  const resetSmeSession = useAIChatShellStore((s) => s.resetSmeSession);

  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = supabasePublicKey ?? "";

  const [messages, setMessages] = useState<BudgetGiftedMessage[]>([]);
  const loadingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [editDraft, setEditDraft] = useState<string | undefined>(undefined);
  const [actionTarget, setActionTarget] = useState<IMessage | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  /** Hide welcome spinner while loading history after "New chat" (empty session). */
  const [suppressWelcomeHistorySpinner, setSuppressWelcomeHistorySpinner] =
    useState(false);
  const [limitMsg, setLimitMsg] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Read by the focus effect without making a usage update re-run it.
  const remainingRef = useRef(remainingChats);
  remainingRef.current = remainingChats;

  useFocusEffect(
    useCallback(() => {
      analytics.aiChatSessionOpened({
        remaining:
          typeof remainingRef.current === "number" ? String(remainingRef.current) : "",
        context: contextType,
      });

      const load = async () => {
        if (!userId || !sessionId) return;
        // Re-focusing a session that is already live must not replace its messages with an older copy.
        let needsServer = false;
        if (loadedSessionRef.current !== sessionId) {
          const cached = getCachedChat(userId, sessionId) ?? (await loadStoredChat(userId, sessionId));
          loadedSessionRef.current = sessionId;
          if (cached) {
            setMessages(cached);
          } else {
            needsServer = true;
            setHistoryLoading(true);
            setMessages([]);
          }
        }
        try {
          if (needsServer) {
            const [history, usage] = await Promise.all([
              fetchChatHistory(userId, sessionId),
              fetchChatUsage(userId),
            ]);
            if (loadedSessionRef.current !== sessionId) return;
            if (history.length > 0) {
              setMessages(history);
              saveChat(userId, sessionId, history);
            }
            if (usage) setUsageMeta(usage.remaining, usage.limit);
          } else {
            const usage = await fetchChatUsage(userId);
            if (usage) setUsageMeta(usage.remaining, usage.limit);
          }
        } catch (e) {
          console.error("Failed to load AI history/usage:", e);
        } finally {
          setSuppressWelcomeHistorySpinner(false);
          setHistoryLoading(false);
        }
      };
      void load();

      return () => {
        abortRef.current?.abort();
      };
    }, [userId, sessionId, contextType, setUsageMeta]),
  );

  // Save after messages settle (debounced, so streaming tokens do not write to storage each time).
  const loadedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !sessionId || messages.length === 0) return;
    if (loadedSessionRef.current !== sessionId) return;
    const timer = setTimeout(() => saveChat(userId, sessionId, messages), 800);
    return () => clearTimeout(timer);
  }, [messages, userId, sessionId]);

  const giftedUser = useMemo(
    () => ({
      _id: USER_ID,
      name: user?.name || "Me",
      avatar: user?.avatar,
    }),
    [user?.name, user?.avatar],
  );

  const aiBubble = useMemo(
    () => ({
      _id: AI_ID,
      name: "AI",
      avatar: FAB_AVATAR,
    }),
    [],
  );

  const runSend = useCallback(
    async (plain: string) => {
      const text = plain.trim();
      if (
        !text ||
        loadingRef.current ||
        limitMsg ||
        !supabaseUrl ||
        !anonKey
      ) {
        return;
      }
      loadingRef.current = true;
      setBusy(true);
      if (contextType === "sme") useAIChatShellStore.getState().markSmeSession(sessionId);
      abortRef.current?.abort();
      abortRef.current = new AbortController();
      const reqStartedAt = Date.now();

      const assistantId = uuidv4();

      LayoutAnimation.configureNext(CHAT_V1_LAYOUT_ANIMATION);
      setMessages((prev) =>
        GiftedChat.append(
          prev,
          [
            {
              _id: uuidv4(),
              text,
              createdAt: new Date(),
              user: giftedUser,
            } as BudgetGiftedMessage,
            {
              _id: assistantId,
              text: " ",
              createdAt: new Date(),
              user: aiBubble,
            } as BudgetGiftedMessage,
          ],
          false,
        ),
      );

      analytics.aiChatMessageSent({
        length: String(text.length),
        is_action: "false",
        context: contextType,
      });

      await refreshStoredSession();
      const auth = await getStoredAuthData();
      const token = auth?.accessToken;
      if (!token || !userId) {
        setMessages((prev) => prev.filter((m) => m._id !== assistantId));
        loadingRef.current = false;
        setBusy(false);
        return;
      }

      let streamed = "";

      try {
      await sendAiChatTurn({
        supabaseUrl,
        anonKey,
        accessToken: token,
        sessionId,
        message: text,
        ianaTimezone: timezone,
        context_type: contextType,
        signal: abortRef.current.signal,
        onToken: (t) => {
          streamed += t;
          setMessages((prev) =>
            prev.map((m) =>
              m._id === assistantId
                ? ({
                  ...m,
                  text: streamed,
                  structured: undefined,
                } as BudgetGiftedMessage)
                : m,
            ),
          );
        },
        onDone: (structured, usage) => {
          if (usage) setUsageMeta(usage.remaining, usage.limit);
          setMessages((prev) =>
            prev.map((m) =>
              m._id === assistantId
                ? ({
                  ...m,
                  text:
                    structured?.type === "text"
                      ? structured.text
                      : streamed || String(m.text ?? ""),
                  structured: structured ?? undefined,
                } as BudgetGiftedMessage)
                : m,
            ),
          );
          analytics.aiChatMessageReceived({
            latency_ms: String(Date.now() - reqStartedAt),
          });
        },
        onLimitError: (p) => {
          analytics.aiChatLimitReached({
            used: String(p.used),
            limit: String(p.limit),
            tier: p.tier ?? "",
          });
          setLimitMsg(
            `You've used ${p.used}/${p.limit} AI chats today (resets at midnight).`,
          );
          setUsageMeta(0, p.limit);
        },
        onHttpError: (status, body) => {
          const consentRequired = status === 403 && body.includes("ai_consent_required");
          const stopped = body.includes("aborted by user");
          setMessages((prev) =>
            prev.map((m) =>
              m._id === assistantId
                ? {
                  ...m,
                  text:
                    streamed || (stopped ? "Stopped." : consentRequired
                      ? "AI assistance is off. Open Profile → AI privacy and choose whether to enable it."
                      : `I'm having trouble connecting right now. Please try again in a moment.`),
                }
                : m,
            ),
          );
        },
      });
      } finally {
        // Always unlock the composer, even if the request threw or timed out.
        loadingRef.current = false;
        setBusy(false);
      }
    },
    [
      activeCycleId,
      aiBubble,
      anonKey,
      giftedUser,
      limitMsg,
      sessionId,
      setUsageMeta,
      supabaseUrl,
      timezone,
      userId,
      contextType,
    ],
  );

  const initialSentRef = useRef(false);

  React.useEffect(() => {
    if (
      !historyLoading &&
      messages.length === 0 &&
      initialMessage &&
      !initialSentRef.current
    ) {
      initialSentRef.current = true;
      void runSend(initialMessage);
    }
  }, [historyLoading, messages.length, initialMessage, runSend]);

  // Edit re-opens a sent message in the composer and drops it with the replies after it.
  const editMessage = useCallback((message: IMessage) => {
    const text = String(message.text);
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m._id === message._id);
      return idx < 0 ? prev : prev.slice(0, idx);
    });
    setEditDraft(text);
  }, []);

  const handleBubbleLongPress = useCallback((_context: any, message: IMessage) => {
    if (!message.text) return;
    setActionTarget(message);
  }, []);

  const renderBubble = useCallback(
    (bubbleProps: BubbleProps<BudgetGiftedMessage>): ReactElement => {
      const current = bubbleProps.currentMessage;
      const isUser = current.user._id === USER_ID;

      const cancelAction = async () => {
        const newStructured =
          current.structured?.type === "action"
            ? { ...current.structured, status: "skipped" as const }
            : current.structured;

        setMessages((prev) =>
          prev.map((m) =>
            m._id === current._id
              ? ({
                ...m,
                structured: newStructured,
              } as BudgetGiftedMessage)
              : m,
          ),
        );

        if (newStructured && supabase) {
          try {
            await supabase
              .from("ai_chat_history")
              .update({ content: JSON.stringify(newStructured) })
              .eq("id", current._id);
          } catch (e) {
            console.error("Failed to persist skip:", e);
          }
        }
      };

      const confirmAction = async () => {
        if (current.structured?.type !== "action") return;
        const { action, payload } = current.structured;

        try {
          if (action === "bulk_create_transactions") {
            type Row = { cat?: string; qty?: number; amt?: number; date?: string };
            const raw = payload.transactions;
            const rows: Row[] = Array.isArray(raw) ? raw : [];
            for (const row of rows) {
              const catMatch = resolveCategoryByAiName(
                String(row.cat ?? ""),
                categories,
              );
              if (!catMatch) continue;
              const qty = Math.max(1, Math.floor(Number(row.qty) || 1));
              const amt = Math.max(0, Number(row.amt) || 0);
              const when = parseOccurredAt(String(row.date));
              for (let j = 0; j < qty; j++) {
                await addTransaction({
                  bucket: catMatch.bucket,
                  categoryId: catMatch.id,
                  amount: amt,
                  occurredAt: when,
                  note: "AI bulk log",
                });
              }
            }
          } else if (action === "update_category_limit") {
            const catId = String(payload.category_id || "");
            const limit = Number(payload.new_limit || 0);
            if (catId && !isNaN(limit)) {
              await updateCategoryLimit(catId, limit);
            }
          } else if (action === "create_category") {
            const name = String(payload.name || "");
            const bucket = (payload.bucket as BudgetBucket) || "wants";
            const limit = Number(payload.limit_amount || 0);
            if (name) {
              await addCategory({ name, bucket, limitAmount: limit });
            }
          } else if (action === "reallocate_budget") {
            const cycleId = activeCycleId;
            if (!cycleId) return;
            const parsePct = (val: any) => {
              if (typeof val === "string") val = val.replace(/%/g, "");
              const n = Number(val);
              if (isNaN(n)) return 0;
              return n > 1 ? n / 100 : n;
            };
            const needs = parsePct(payload.needs_pct);
            const wants = parsePct(payload.wants_pct);
            const savings = parsePct(payload.savings_pct);
            if (!isNaN(needs) && !isNaN(wants) && !isNaN(savings)) {
              await updateCycleAllocation(
                cycleId,
                { needsPct: needs, wantsPct: wants, savingsPct: savings },
                { reallocationReason: "AI suggested reallocation" },
              );
            }
          } else if (action === "record_debt_payment") {
            const debtId = String(payload.debt_id || "");
            const amt = Number(payload.amount || 0);
            if (debtId && amt > 0 && recordDebtPayment) {
              await recordDebtPayment(debtId, amt);
            }
          }
          const newStructured =
            current.structured?.type === "action"
              ? { ...current.structured, status: "applied" as const }
              : current.structured;

          setMessages((prev) =>
            prev.map((m) =>
              m._id === current._id
                ? ({
                  ...m,
                  structured: newStructured,
                } as BudgetGiftedMessage)
                : m,
            ),
          );

          if (newStructured && supabase) {
            try {
              await supabase
                .from("ai_chat_history")
                .update({ content: JSON.stringify(newStructured) })
                .eq("id", current._id);
            } catch (e) {
              console.error("Failed to persist apply:", e);
            }
          }

          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => undefined);
          analytics.aiActionConfirmed({ action });
        } catch (e) {
          console.error("Action failed:", e);
          Alert.alert("Action Failed", "Something went wrong while performing this action.");
          void cancelAction();
          analytics.aiActionFailed({ action });
          return;
        }
      };

      const isSkipped =
        current.structured?.type === "action" &&
        (current.structured.status === "skipped" ||
          current.structured.status === "applied");

      return (
        <View style={{ marginBottom: chatTheme.messageRowGap, flexShrink: 1 }}>
          <Bubble
            {...(bubbleProps as unknown as React.ComponentProps<typeof Bubble>)}
            containerStyle={{
              right: { paddingRight: 14, paddingLeft: 14, marginTop: 0 },
              left: { paddingLeft: 0, paddingRight: 14, marginTop: 0 },
            }}
            wrapperStyle={{
              right: {
                backgroundColor: chatTheme.userBubbleBg,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: chatTheme.userBubbleBorder,
                ...userBubbleShadow,
              },
              left: {
                backgroundColor: "transparent",
                borderRadius: 0,
                borderWidth: 0,
                elevation: 0,
                shadowOpacity: 0,
                marginLeft: -8,
              },
            }}
            textStyle={{
              left: {
                color: chatTheme.assistantBubbleText,
                fontSize: 15,
                lineHeight: 21,
              },
              right: {
                color: chatTheme.userBubbleText,
                fontSize: 15,
                lineHeight: 21,
              },
            }}
          />
          {!isUser && current.structured?.type === "action" ? (
            <View style={{ paddingLeft: 0, paddingRight: 14, width: "100%" }}>
              <AIActionCard
                message={current.structured}
                categories={categories}
                debts={debts}
                onConfirm={confirmAction}
                isSkipped={isSkipped}
                onCancel={() => {
                  const act =
                    current.structured?.type === "action"
                      ? current.structured.action
                      : "";
                  void cancelAction();
                  analytics.aiActionCancelled({ action: act });
                }}
              />
            </View>
          ) : null}
        </View>
      );
    },
    [
      addTransaction,
      categories,
      addCategory,
      updateCategoryLimit,
      updateCycleAllocation,
      recordDebtPayment,
      activeCycleId,
      debts,
      handleBubbleLongPress,
    ],
  );

  const handleRegenerate = useCallback(() => {
    // GiftedChat inverted: index 0 is newest; scan forward for the latest user turn.
    let lastUserMsg: BudgetGiftedMessage | undefined;
    let idx = -1;
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].user._id === AI_CHAT_USER_ID) {
        lastUserMsg = messages[i];
        idx = i;
        break;
      }
    }
    if (!lastUserMsg || idx === -1) return;

    setMessages(messages.slice(idx + 1));
    void runSend(String(lastUserMsg.text));
  }, [messages, runSend]);

  const headerSubtitle =
    remainingChats != null && chatLimit != null
      ? `${remainingChats} of ${chatLimit} chats left today`
      : undefined;
  // One quota per user per day, shared by every session, so a new chat does not reset it.
  const startNewChat = () => {
    setSuppressWelcomeHistorySpinner(true);
    if (contextType === "sme") resetSmeSession();
    else resetSession();
    setMessages([]);
  };

  const topChromeHeight = insets.top + 64;
  const composerDisabled = busy || !!limitMsg;

  const lastAssistantMsgWithChips = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.user._id === AI_CHAT_ASSISTANT_ID && m.structured?.chips?.length) {
        return m;
      }
    }
    return null;
  }, [messages]);

  return (
    <>
      <StandardHeader
        title={contextType === "debt" ? "Debt Assistant" : contextType === "sme" ? "SME Assistant" : "CediWise AI"}
        centered
        centeredSideWidth={CHAT_HEADER_SIDE_WIDTH}
        leading={
          <BackButton
            onPress={() => {
              abortRef.current?.abort();
              onClose();
            }}
          />
        }
        actions={[
          <Pressable
            key="new-chat"
            {...({ variant: "primary" } as object)}
            onPress={startNewChat}
            style={chatHeaderStyles.actionTrigger}
            className="rounded-full bg-emerald-500"
            accessibilityLabel="Start a new chat"
            accessibilityRole="button">
            <Plus size={20} color="#020617" />
          </Pressable>,
          <Pressable
            key="history"
            onPress={() => setHistoryOpen(true)}
            style={chatHeaderStyles.actionTrigger}
            accessibilityLabel="Chat history"
            accessibilityRole="button">
            <Clock size={20} color="#94a3b8" />
          </Pressable>,
        ]}
      />
      <View
        style={{
          flex: 1,
          backgroundColor: chatTheme.surface,
          paddingBottom: insets.bottom,
        }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={0}>
        <BudgetChatV1
          messages={messages}
          onLongPressMessage={handleBubbleLongPress}
          giftedUser={giftedUser as IMessage["user"]}
          topChromeHeight={topChromeHeight}
          chipOptions={[]}
          welcomeTitle="CediWise AI"
          welcomeSubtitle={contextType === 'debt' ? "Ask about paying off debt faster." : contextType === 'sme' ? "Ask about your sales, expenses, profit or VAT." : "Ask about your budget or spending."}
          onSendPlain={(t) => {
            void runSend(t);
          }}
          renderAboveComposer={
            lastAssistantMsgWithChips ? (
              <SuggestionChips
                chips={lastAssistantMsgWithChips.structured!.chips!}
                disabled={composerDisabled}
                onPick={(p) => {
                  void runSend(p);
                }}
              />
            ) : (
              <QuickPrompts
                mode={contextType}
                healthScore={healthScore}
                debtToIncomeRatio={debtToIncomeRatio}
                disabled={composerDisabled}
                onPick={(p) => {
                  void runSend(p);
                }}
              />
            )
          }
          limitBanner={limitMsg}
          quota={remainingChats != null && chatLimit != null ? { remaining: remainingChats, limit: chatLimit } : null}
          busy={busy}
          onStop={() => abortRef.current?.abort()}
          welcomeLoading={
            historyLoading && !suppressWelcomeHistorySpinner
          }
          composerDisabled={composerDisabled}
          composerPlaceholder={contextType === 'debt' ? "Ask about your debts..." : contextType === 'sme' ? "Ask about your business..." : "Ask about your budget..."}
          initialDraft={editDraft ?? initialDraft}
          headerTitle={contextType === 'debt' ? "Debt Assistant" : contextType === 'sme' ? "SME Assistant" : "CediWise AI"}
          headerSubtitle={headerSubtitle}
          onClose={() => {
            abortRef.current?.abort();
            onClose();
          }}
          onRegenerate={handleRegenerate}
          headerSpacerHeight={insets.top + 64}
          renderBubble={renderBubble}
        />
      </KeyboardAvoidingView>
      </View>
      <AIChatHistorySheet
        userId={userId}
        currentSessionId={sessionId}
        isOpen={historyOpen}
        onOpenChange={setHistoryOpen}
        include={(sid) =>
          contextType === "sme" ? smeSessionIds.includes(sid) : !smeSessionIds.includes(sid)
        }
        onSelectSession={(sid) => {
          setSuppressWelcomeHistorySpinner(false);
          useAIChatShellStore.setState(
            contextType === "sme" ? { smeSessionId: sid } : { sessionId: sid },
          );
        }}
      />
      <ChatMessageActionSheet
        message={actionTarget ? { text: String(actionTarget.text), isUser: actionTarget.user._id === USER_ID } : null}
        onClose={() => setActionTarget(null)}
        onCopy={() => { if (actionTarget) void Clipboard.setStringAsync(String(actionTarget.text)); }}
        onShare={() => { if (actionTarget) void Share.share({ message: String(actionTarget.text) }); }}
        onEdit={() => { if (actionTarget) editMessage(actionTarget); }}
      />
    </>
  );
}
