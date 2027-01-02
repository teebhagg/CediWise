import { getCachedChat, loadStoredChat, saveChat } from "@/utils/aiChatCache";
import { AIActionCard } from "@/components/features/ai/AIActionCard";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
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
  sendAiChatTurn,
} from "@/hooks/aiChatTransport";
import {
  AI_CHAT_ASSISTANT_ID,
  AI_CHAT_USER_ID,
} from "@/types/ai";

import { useAIChatShellStore } from "@/stores/aiChatShellStore";
import type { AIActionStatus } from "@/types/ai";
import type { BudgetCategory, Debt } from "@/types/budget";
import { type AIActionHandlers, confirmAIAction, isActionSaved, planAIAction, setAIActionStatus, settleAIAction } from "@/utils/aiActions";
import { finishReply } from "@/utils/aiChatReply";
import { analytics } from "@/utils/analytics";
import { getAIErrorCategory } from "@/utils/aiSuggestionError";
import { getStoredAuthData, refreshStoredSession } from "@/utils/auth";
import { supabase, supabasePublicKey } from "@/utils/supabase";
import { uuidv4 } from "@/utils/uuid";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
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
  useWindowDimensions,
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


const userBubbleShadow = Platform.select<ViewStyle>({
  ios: {
    shadowColor: "#10b981",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 14,
  },
  android: { elevation: 8 },
});

export interface AIUnifiedChatPanelProps {
  userId: string | null | undefined;
  timezone: string;
  categories: BudgetCategory[];
  /** The active cycle's current split; null when there is no budget yet. */
  split: { needsPct: number; wantsPct: number; savingsPct: number } | null;
  healthScore?: { score: number } | null;
  contextType?: "budget" | "debt" | "sme";
  /** How confirmed proposals are saved. Leave out in a chat that cannot change anything. */
  actions?: AIActionHandlers;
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
    split,
    healthScore,
    actions,
    debts,
    debtToIncomeRatio,
    onClose,
    initialMessage,
    initialDraft,
    contextType = "budget",
  } = props;

  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const aiAssistant = useFeatureIntro("ai-assistant", userId);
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
                  ...finishReply(structured, streamed),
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
                  failed: !streamed && !stopped && !consentRequired,
                  text:
                    streamed || (stopped ? "Stopped." : consentRequired
                      ? "AI assistance is off. You can turn it on in Profile → AI and memory."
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

  // Finish what an earlier visit saved but could not mark as applied.
  const settling = useRef(new Set<string>());
  useEffect(() => {
    if (!actions) return;
    for (const { structured } of messages) {
      if (structured?.type !== "action" || structured.status !== "applying" || !structured.actionId) continue;
      if (settling.current.has(structured.actionId) || !isActionSaved(structured, actions)) continue;
      settling.current.add(structured.actionId);
      void settleAIAction(structured.actionId, "applied").catch(() => undefined);
    }
  }, [messages, actions]);

  const actionsInProgress = useRef(new Set<IMessage["_id"]>());
  /** Undo lasts while this chat is open; afterwards the change can be edited on its own screen. */
  const undoActions = useRef(new Map<IMessage["_id"], () => Promise<void>>());

  const renderBubble = useCallback(
    (bubbleProps: BubbleProps<BudgetGiftedMessage>): ReactElement => {
      const current = bubbleProps.currentMessage;
      const isUser = current.user._id === USER_ID;

      // Older chats can hold payoff comparisons, which are answers with nothing to confirm.
      const proposal = current.structured?.type === "action" && current.structured.action !== "suggest_payoff_strategy"
        ? current.structured
        : null;
      const plan = !proposal
        ? null
        : actions
          ? planAIAction(proposal, { categories, debts: debts ?? [], split })
          : { error: "I can't make changes from this chat." };
      // Saved, but the app was closed before it could be marked as applied.
      const shown = proposal?.status === "applying" && actions && isActionSaved(proposal, actions)
        ? { ...proposal, status: "applied" as const } : proposal;
      const showStatus = (status: AIActionStatus) =>
        setMessages((prev) => prev.map((m) =>
          m._id === current._id && m.structured?.type === "action"
            ? { ...m, structured: { ...m.structured, status } }
            : m,
        ));
      /** Runs one step at a time per proposal, so a second tap does nothing. */
      const once = async (work: () => Promise<void>) => {
        if (actionsInProgress.current.has(current._id)) return;
        actionsInProgress.current.add(current._id);
        try {
          await work();
        } finally {
          actionsInProgress.current.delete(current._id);
        }
      };

      const cancelAction = () => once(async () => {
        if (!proposal) return;
        showStatus("skipped");
        analytics.aiActionCancelled({ action: proposal.action });
        // Skipping saves nothing, so a failure here only means the card may be offered again.
        if (proposal.actionId) await setAIActionStatus(proposal.actionId, "skipped").catch(() => undefined);
      });

      const confirmAction = () => once(async () => {
        if (!proposal || !plan || "error" in plan || !actions) return;
        if (!proposal.actionId) {
          Alert.alert("This suggestion has expired", "Nothing was changed. Ask me again and I'll make a new one.");
          return;
        }
        const result = await confirmAIAction({ ...proposal, actionId: proposal.actionId }, plan, actions);
        if (result.outcome === "handled") {
          if (result.status === "applying") {
            Alert.alert("Already being saved", "You confirmed this on another phone. It will show here once that phone has saved it.");
          } else showStatus(result.status);
          return;
        }
        if (result.outcome === "failed") {
          if (result.reason === "save") {
            console.error("AI action failed:", getAIErrorCategory(result.error));
            analytics.aiActionFailed({ action: proposal.action });
          }
          Alert.alert("Not saved", {
            missing: "Nothing was changed, because this suggestion wasn't stored. Ask me again and I'll make a new one.",
            offline: "I couldn't reach CediWise, so nothing was changed. Check your connection and try again.",
            save: "Nothing was changed. Please try again.",
          }[result.reason]);
          return;
        }
        if (result.undo) undoActions.current.set(current._id, result.undo);
        showStatus("applied");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        analytics.aiActionConfirmed({ action: proposal.action });
      });

      const undoAction = () => once(async () => {
        const undo = undoActions.current.get(current._id);
        if (!undo || !proposal) return;
        try {
          await undo();
        } catch (e) {
          Alert.alert("Couldn't undo", e instanceof Error && e.message ? e.message : "Please try again.");
          return;
        }
        undoActions.current.delete(current._id);
        showStatus("undone");
        if (proposal.actionId) await settleAIAction(proposal.actionId, "undone").catch(() => undefined);
      });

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
          {!isUser && shown && plan ? (
            <View style={{ paddingRight: 14, width: Math.min(windowWidth - 48, 480) }}>
              <AIActionCard
                message={shown}
                plan={plan}
                canUndo={undoActions.current.has(current._id)}
                onConfirm={confirmAction}
                onCancel={cancelAction}
                onUndo={undoAction}
              />
            </View>
          ) : null}
        </View>
      );
    },
    [
      actions,
      categories,
      debts,
      split,
      windowWidth,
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
      <FeatureIntroSheet intro={FEATURE_INTROS["ai-assistant"]} isOpen={aiAssistant.isOpen} onOpenChange={aiAssistant.onOpenChange} />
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
          welcomeTitle="Hi, I'm Kwadwo"
          welcomeSubtitle={contextType === 'debt' ? "I'm your CediWise AI. Ask me about paying off debt faster." : contextType === 'sme' ? "I'm your CediWise AI. Ask me about your sales, expenses, profit or VAT." : "I'm your CediWise AI. Ask me about your budget or spending."}
          welcomeFooter={
            <Pressable
              onPress={() => router.push("/profile/ai-privacy" as never)}
              accessibilityRole="link"
              className="min-h-[44px] px-7 justify-center">
              <Text style={{ color: "#94a3b8", fontSize: 13, lineHeight: 19, textAlign: "center" }}>
                {contextType === "sme"
                  ? "AI is on. It uses your business records and what you tell it. "
                  : "AI is on. It uses your budget and what you tell it. "}
                <Text style={{ color: "#6ee7b7", fontWeight: "600" }}>AI and memory settings</Text>
              </Text>
            </Pressable>
          }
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
