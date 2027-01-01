import { EmptyChipGrid } from "./empty-chat-options";
import { ChatHeader } from "./header";
import { InputBar } from "./input-bar";
import type { IChipOption } from "./types";
import { useResponsive } from "@/helpers/hooks/use-responsive";
import type { AIChatStructuredMessage } from "@/types/ai";
import { chatTheme } from "@/constants/chatTheme";
import { Kwadwo } from "@/components/mascot/Kwadwo";
import Markdown from "@ronradtke/react-native-markdown-display";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from "expo-font";
import type { ReactElement } from "react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  LayoutAnimation,
  StyleSheet,
  Text,
  View,
  type FlatListProps,
} from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useKeyboardState } from "react-native-keyboard-controller";
import {
  GiftedChat,
  type BubbleProps,
  type IMessage,
} from "react-native-gifted-chat";
import { Ionicons } from "@expo/vector-icons";
import { replyText } from "@/utils/aiChatReply";

export const CHAT_V1_LAYOUT_ANIMATION = {
  duration: 900,
  create: {
    type: LayoutAnimation.Types.easeOut,
    property: LayoutAnimation.Properties.opacity,
  },
  update: {
    type: LayoutAnimation.Types.easeOut,
  },
  delete: {
    type: LayoutAnimation.Types.easeOut,
    property: LayoutAnimation.Properties.opacity,
  },
};

export type BudgetGiftedMessage = IMessage & {
  structured?: AIChatStructuredMessage | null;
  /** The reply never arrived; the text explains why. */
  failed?: boolean;
};

export type BudgetChatV1Props = {
  messages: BudgetGiftedMessage[];
  giftedUser: IMessage["user"];
  /** Header + list top offset (safe area / sheet chrome). */
  topChromeHeight: number;
  chipOptions?: IChipOption[];
  welcomeTitle: string;
  welcomeSubtitle: string;
  /** Shown under the welcome text, for example how the AI uses data. */
  welcomeFooter?: React.ReactNode;
  onSendPlain: (text: string) => void;
  onLongPressMessage?: (context: unknown, message: BudgetGiftedMessage) => void;
  /** Shown above the expanding composer (e.g. horizontal quick prompts). */
  renderAboveComposer?: React.ReactNode;
  limitBanner?: string | null;
  /** Always-visible daily chat quota shown above the conversation. */
  quota?: { remaining: number; limit: number } | null;
  /** Reserves the top band for a shared StandardHeader rendered by the caller. */
  headerSpacerHeight?: number;
  /** Request in flight: the send button becomes Stop. */
  busy?: boolean;
  onStop?: () => void;
  /** Empty-state spinner under welcome subtitle (e.g. loading persisted chat history). */
  welcomeLoading?: boolean;
  composerDisabled?: boolean;
  composerPlaceholder?: string;
  initialDraft?: string;
  headerTitle: string;
  headerSubtitle?: string;
  onClose: () => void;
  renderHeaderActions?: () => React.ReactNode;
  onRegenerate?: () => void;
  /** GiftedChat list background */
  surfaceColor?: string;
  renderBubble: (props: BubbleProps<BudgetGiftedMessage>) => ReactElement;
};

export function BudgetChatV1({
  messages,
  giftedUser,
  topChromeHeight,
  chipOptions = [],
  welcomeTitle,
  welcomeSubtitle,
  welcomeFooter,
  onSendPlain,
  onLongPressMessage,
  renderAboveComposer,
  limitBanner,
  quota,
  headerSpacerHeight,
  busy,
  onStop,
  welcomeLoading,
  composerDisabled,
  composerPlaceholder = "Ask about your budget…",
  initialDraft,
  headerTitle,
  headerSubtitle,
  onClose,
  renderHeaderActions,
  onRegenerate,
  surfaceColor = "#020617",
  renderBubble,
}: BudgetChatV1Props) {
  const screen = useResponsive();
  const keyboardHeight = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  const typing = keyboardHeight > 0;

  const [fontLoaded] = useFonts({
    "Figtree-Medium": require("@/assets/fonts/Figtree-Medium.ttf"),
    "Figtree-Regular": require("@/assets/fonts/Figtree-Regular.ttf"),
  });

  const appendUserMessage = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t || composerDisabled) return;
      LayoutAnimation.configureNext(CHAT_V1_LAYOUT_ANIMATION);
      atBottomRef.current = true;
      onSendPlain(t);
    },
    [composerDisabled, onSendPlain],
  );

  // Get display width
  const { width } = useResponsive();

  type BudgetGiftedChatProps = React.ComponentProps<
    typeof GiftedChat<BudgetGiftedMessage>
  >;
  type BudgetGiftedChatListRef = NonNullable<
    BudgetGiftedChatProps["messagesContainerRef"]
  >["current"];
  type BudgetGiftedListViewProps = NonNullable<
    BudgetGiftedChatProps["listProps"]
  > & Pick<FlatListProps<BudgetGiftedMessage>, "contentContainerStyle">;
  const flatListRef = useRef<BudgetGiftedChatListRef>(null!);
  // The list stays anchored to the newest message until the reader scrolls up.
  const atBottomRef = useRef(true);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  // Reanimated 4 cannot copy Date objects into worklets; gifted-chat accepts numeric timestamps.
  const giftedMessages = useMemo(
    () => messages.map((m) => ({ ...m, createdAt: new Date(m.createdAt).getTime() })),
    [messages],
  );
  const offsetY = useRef(0);
  const layoutHeight = useRef(0);
  const listViewProps: BudgetGiftedListViewProps = {
    keyboardShouldPersistTaps: "handled",
    onScroll: ({ contentOffset, contentSize, layoutMeasurement }) => {
      const scrolledUp = contentOffset.y < offsetY.current;
      offsetY.current = contentOffset.y;
      layoutHeight.current = layoutMeasurement.height;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;
      // A tall new card also adds distance; only the reader scrolling up should stop the list following.
      atBottomRef.current = distanceFromBottom <= 120 || (atBottomRef.current && !scrolledUp);
      setShowScrollBtn(distanceFromBottom > 120);
    },
    // New or streamed content grows the list: keep the newest message in view without a jump.
    onContentSizeChange: () => {
      if (atBottomRef.current) flatListRef.current?.scrollToEnd({ animated: false });
    },
    onLayout: ({ nativeEvent }) => {
      layoutHeight.current = nativeEvent.layout.height;
    },
    contentContainerStyle: {
      // Clears the quota meter so the first message is not drawn under it.
      paddingTop: screen.rv({
        compact: 8,
        medium: 24,
        expanded: 32,
      }) + (quota ? 56 : 0),
      paddingBottom: screen.rv({
        compact: 12,
        medium: 20,
        expanded: 24,
      }),
    },
  };

  const isUserMsg = (uid: unknown) => String(uid) === String(giftedUser._id);

  const renderChatEmpty = useCallback(
    () => (
      <View style={{ flex: 1, transform: [{ scaleY: -1 }] }}>
        <View
          style={{
            justifyContent: "center",
            alignItems: "center",
            // Without the keyboard's height he would sit behind the composer while someone types.
            height: Math.max(
              100,
              screen.rv({
                compact: screen.height - topChromeHeight - 250,
                nano: screen.height - topChromeHeight - 250,
                medium: screen.height - topChromeHeight - 250,
                expanded: screen.height * 0.2,
              }) - keyboardHeight,
            ),
          }}>
          <View style={{ alignItems: "center", gap: 12 }}>
            <Kwadwo size={screen.rf(typing ? 96 : 132)} />
            <Text
              style={{
                fontSize: screen.rf(28),
                color: "#f8fafc",
                fontFamily: fontLoaded ? "Figtree-Medium" : undefined,
                textAlign: "center",
                letterSpacing: -0.5,
              }}>
              {welcomeTitle}
            </Text>
            {typing ? null : (
            <Text
              style={{
                fontSize: screen.rf(16),
                color: "#94a3b8",
                fontFamily: fontLoaded ? "Figtree-Regular" : undefined,
                textAlign: "center",
                paddingHorizontal: 28,
                lineHeight: screen.rf(24),
              }}>
              {welcomeSubtitle}
            </Text>
            )}
            {typing ? null : welcomeFooter}
            {welcomeLoading && (
              <View style={{ marginTop: 16 }}>
                <ActivityIndicator
                  size="small"
                  color={chatTheme.accentEmerald}
                />
              </View>
            )}
          </View>
          <View
            style={{
              marginTop: screen.rf(24),
              width: "100%",
              paddingHorizontal: screen.rf(12),
            }}>
            <EmptyChipGrid
              options={chipOptions}
              columns={2}
              containerStyle={{
                paddingHorizontal: screen.rf(16),
              }}
              labelStyle={{
                fontFamily: fontLoaded ? "Figtree-Regular" : undefined,
                fontSize: screen.rv({
                  compact: 13,
                  medium: 15,
                  expanded: 16,
                  nano: 12,
                }),
              }}
            />
          </View>
        </View>
      </View>
    ),
    [
      screen,
      topChromeHeight,
      welcomeTitle,
      welcomeSubtitle,
      welcomeFooter,
      welcomeLoading,
      fontLoaded,
      chipOptions,
      keyboardHeight,
      typing,
    ],
  );

  return (
    <View style={[styles.container, { backgroundColor: surfaceColor }]}>
      <LinearGradient
        pointerEvents="none"
        colors={[...chatTheme.gradientColors]}
        locations={[...chatTheme.gradientLocations]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {headerSpacerHeight != null ? (
        <View style={{ height: headerSpacerHeight }} />
      ) : (
        <ChatHeader
          mode="sheet"
          unifiedHeader
          title={headerTitle}
          subtitle={headerSubtitle}
          onClosePress={onClose}
          backgroundColor={surfaceColor}
          renderActions={renderHeaderActions}
        />
      )}

      {quota ? <QuotaMeter remaining={quota.remaining} limit={quota.limit} /> : null}

      {limitBanner ? (
        <View style={styles.limitPill}>
          <Text style={styles.limitBanner}>{limitBanner}</Text>
        </View>
      ) : null}

      <GiftedChat<BudgetGiftedMessage>
        messagesContainerRef={flatListRef}
        messages={giftedMessages}
        renderMessageText={(props) => {
          const msg = props.currentMessage;
          const isUser = isUserMsg(msg?.user._id);

          if (isUser) {
            return (
              <View style={styles.messageTextPad}>
                <Text
                  style={{
                    color: chatTheme.userBubbleText,
                    fontSize: 15,
                    lineHeight: 21,
                    fontFamily: fontLoaded ? "Figtree-Regular" : undefined,
                  }}>
                  {msg?.text}
                </Text>
              </View>
            );
          }

          return (
            <View style={styles.messageTextPad}>
              {msg?.failed ? (
                <View style={{ marginLeft: -4 }}>
                  <Kwadwo mood="scared" size={56} />
                </View>
              ) : null}
              {!msg || !replyText(msg) ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: -4 }}>
                  <Kwadwo mood="thinking" size={40} />
                  <TypingDots />
                </View>
              ) : (
                <Markdown
                  style={{
                    body: {
                      color: chatTheme.assistantBubbleText,
                      fontSize: 15,
                      lineHeight: 22,
                      fontFamily: fontLoaded ? "Figtree-Regular" : undefined,
                    },
                    link: { color: chatTheme.accentEmerald },
                    strong: {
                      fontWeight: "bold",
                      color: chatTheme.accentEmerald,
                    },
                    heading2: {
                      fontSize: 18,
                      fontFamily: fontLoaded ? "Figtree-Medium" : undefined,
                      color: "#ffffff",
                      marginTop: 12,
                      marginBottom: 6,
                    },
                    heading3: {
                      fontSize: 16,
                      fontFamily: fontLoaded ? "Figtree-Medium" : undefined,
                      color: "#f8fafc",
                      marginTop: 10,
                      marginBottom: 4,
                    },
                    paragraph: {
                      marginVertical: 6,
                    },
                    hr: {
                      backgroundColor: chatTheme.headerDivider,
                      height: 1,
                      marginVertical: 12,
                    },
                    blockquote: {
                      borderLeftWidth: 3,
                      borderLeftColor: chatTheme.accentEmerald,
                      paddingLeft: 12,
                      opacity: 0.8,
                      marginVertical: 6,
                    },
                    bullet_list: { marginVertical: 6, width: width - 72 },
                    ordered_list: { marginVertical: 6, width: width - 72 },
                    list_item: { marginBottom: 6 },
                  }}>
                  {replyText(msg)}
                </Markdown>
              )}
            </View>
          );
        }}
        renderAvatar={() => null}
        renderBubble={renderBubble}
        onSend={() => {
          /* composer uses InputBar + onSendPlain */
        }}
        user={giftedUser}
        /** `true` is required for GiftedChat's scrollToBottom and proper layout. */
        isInverted={false}
        renderInputToolbar={() => (
          <View style={{ backgroundColor: "transparent" }}>
            {messages.length > 0 ? renderAboveComposer : null}
            <InputBar
              initialValue={initialDraft}
              busy={busy}
              onStop={onStop}
              autoFocus={!!initialDraft}
              onSend={(message) => {
                appendUserMessage(message);
              }}
              disabled={!!composerDisabled}
              placeholder={composerPlaceholder}
              maxLength={1500}
            />
          </View>
        )}
        renderChatEmpty={renderChatEmpty}
        onLongPressMessage={onLongPressMessage}
        listProps={listViewProps}
        messagesContainerStyle={{ backgroundColor: "transparent" }}
      />
      {showScrollBtn && (
        <Pressable
          onPress={() => flatListRef.current?.scrollToEnd({ animated: true })}
          style={({ pressed }) => ({
            position: "absolute",
            bottom: 180,
            left: width / 2 - 20,
            zIndex: 9999,
            backgroundColor: chatTheme.cardGlass,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: chatTheme.border,
            borderRadius: 20,
            width: 40,
            height: 40,
            justifyContent: "center",
            alignItems: "center",
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.3,
            shadowRadius: 4,
            elevation: 10,
            opacity: pressed ? 0.2 : 1,
          })}>
          <Ionicons name="chevron-down" size={20} color="#f8fafc" />
        </Pressable>
      )}
    </View>
  );
}

/** Daily chat quota: count left plus a bar; turns amber when few are left. */
function QuotaMeter({ remaining, limit }: { remaining: number; limit: number }) {
  const ratio = limit > 0 ? Math.min(1, Math.max(0, remaining / limit)) : 0;
  const low = remaining <= 3;
  const tone = low ? "#FBBF24" : "#34D399";
  return (
    <View style={styles.quotaMeter} accessibilityRole="text" accessibilityLabel={`${remaining} of ${limit} chats left today`}>
      <View style={styles.quotaRow}>
        <Text style={styles.quotaLabel}>Chats left today</Text>
        <Text style={[styles.quotaCount, { color: tone }]}>{remaining} of {limit}</Text>
      </View>
      <View style={styles.quotaTrack}>
        <View style={[styles.quotaFill, { width: `${ratio * 100}%`, backgroundColor: tone }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  quotaMeter: {
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(148,163,184,0.16)",
    backgroundColor: "#0F172A",
    gap: 8,
  },
  quotaRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  quotaLabel: { color: "#CBD5E1", fontSize: 13, fontFamily: "Figtree-Medium" },
  quotaCount: { color: "#34D399", fontSize: 13, fontVariant: ["tabular-nums"], fontFamily: "Figtree-Bold" },
  quotaTrack: { height: 4, borderRadius: 2, backgroundColor: "rgba(148,163,184,0.18)", overflow: "hidden" },
  quotaFill: { height: "100%", borderRadius: 2 },
  container: {
    flex: 1,
    overflow: "hidden",
  },
  messageTextPad: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  limitPill: {
    marginHorizontal: 16,
    marginTop: 4,
    alignSelf: "stretch",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "rgba(250, 204, 21, 0.1)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(250, 204, 21, 0.35)",
  },
  limitBanner: {
    color: "#fde68a",
    fontSize: 12,
    lineHeight: 17,
  },
});

function TypingDots() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const animate = () => {
      Animated.loop(
        Animated.sequence([
          Animated.stagger(150, [
            Animated.timing(dot1, {
              toValue: 1,
              duration: 200,
              useNativeDriver: true,
            }),
            Animated.timing(dot2, {
              toValue: 1,
              duration: 200,
              useNativeDriver: true,
            }),
            Animated.timing(dot3, {
              toValue: 1,
              duration: 200,
              useNativeDriver: true,
            }),
          ]),
          Animated.stagger(150, [
            Animated.timing(dot1, {
              toValue: 0.3,
              duration: 200,
              useNativeDriver: true,
            }),
            Animated.timing(dot2, {
              toValue: 0.3,
              duration: 200,
              useNativeDriver: true,
            }),
            Animated.timing(dot3, {
              toValue: 0.3,
              duration: 200,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ).start();
    };
    animate();
  }, [dot1, dot2, dot3]);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingVertical: 4,
      }}>
      <Animated.View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: chatTheme.accentEmerald,
          opacity: dot1,
        }}
      />
      <Animated.View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: chatTheme.accentEmerald,
          opacity: dot2,
        }}
      />
      <Animated.View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: chatTheme.accentEmerald,
          opacity: dot3,
        }}
      />
    </View>
  );
}
