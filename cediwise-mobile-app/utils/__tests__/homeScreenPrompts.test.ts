/**
 * Home prompt wiring: renders the real screen with its data sources stubbed, so a
 * priority rule that is not connected to the screen fails here.
 */
import React from "react";
// react-dom ships no types here; only this one function is used.
const { renderToStaticMarkup } = require("react-dom/server") as { renderToStaticMarkup: (node: unknown) => string };

const mockState = {
  home: {} as Record<string, unknown>,
  whatsNewReady: true,
  whatsNewArgs: null as null | { suppressCard?: boolean },
  tour: false,
  connected: true,
  feedbackVisible: null as null | boolean,
  feedbackDue: true,
  paid: false,
  variableMonth: null as null | object,
};

function mockModule(names: string[]) {
  const module: Record<string, unknown> = { __esModule: true };
  for (const name of names) {
    module[name] = ({ children, ...props }: Record<string, unknown>) =>
      require("react").createElement(name, props, children);
  }
  return module;
}
const mockStore = (values: Record<string, unknown>) =>
  Object.assign((select: (s: unknown) => unknown) => select(values), { getState: () => values });

jest.mock("react-native", () => ({ ...mockModule(["Text", "View"]), Platform: { OS: "ios", select: (o: any) => o.ios }, StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: mockModule(["ScrollView", "View"]), useReducedMotion: () => false }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("react-native-lumen", () => mockModule(["TourZone"]));
jest.mock("heroui-native", () => ({ Avatar: Object.assign(() => null, { Fallback: () => null, Image: () => null }) }));
jest.mock("lucide-react-native", () => new Proxy({ __esModule: true }, { get: (t: any, k) => (k in t ? t[k] : () => null) }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));

jest.mock("@/components/common/PullRefresh", () => mockModule(["PullRefreshControl", "PullRefreshRow"]));
jest.mock("@/components/PlatformPressable", () => mockModule(["Pressable"]));
jest.mock("@/components/header/NativeTabStack", () => mockModule(["NativeLargeTitleSubtitle"]));
jest.mock("@/components/header/IOSHeaderButton", () => ({ isIOS26OrLater: () => false }));
jest.mock("@/components/CediWiseHeader", () => ({ ...mockModule(["ExpandedHeader"]), DEFAULT_STANDARD_HEIGHT: 0 }));
jest.mock("@/components/header/useExpandedHeaderScroll", () => ({ useExpandedHeaderScroll: () => ({ scrollY: 0, pullY: 0, expandedHeight: 0, headerInsetTop: 0 }) }));
jest.mock("@/components/header/useHeaderScrollIndicator", () => ({ useHeaderScrollIndicator: () => ({}) }));
jest.mock("@/utils/screenHeaderInsets", () => ({ getExpandedHeaderNativeScrollPaddingTop: () => 0, getNativeExpandedHeaderSnapProps: () => ({}), getNativeHeaderScrollInsetAdjustmentBehavior: () => "never", usesIOS26NativeHeader: () => false }));
jest.mock("@/components/BatchTransactionModal", () => mockModule(["BatchTransactionModal"]));
jest.mock("@/components/features/home/DiscoveryHeroCard", () => mockModule(["DiscoveryHeroCard"]));
jest.mock("@/components/features/finance/FinanceHeaderStrip", () => ({ ...mockModule(["FinanceHeaderStrip"]), FINANCE_STRIP_HEIGHT: 0 }));
jest.mock("@/components/CardStack", () => ({ CardStack: ({ items }: { items: { title: string }[] }) => items[0].title }));
jest.mock("@/hooks/useSmartTip", () => ({ useSmartTip: () => ({ title: "Smart tip" }) }));
jest.mock("@/contexts/TierContext", () => ({ useTierContext: () => ({ canAccessBudget: mockState.paid }) }));
jest.mock("@/hooks/useFinanceSuggestion", () => ({ useFinanceSuggestion: () => ({ suggestion: null }) }));
jest.mock("@/hooks/useAutoSyncOnFocus", () => ({ useAutoSyncOnFocus: () => undefined }));
jest.mock("@/components/features/home/MonthlyActivitiesCard", () => mockModule(["MonthlyActivitiesCard"]));
jest.mock("@/components/features/home/VaultHeroCard", () => mockModule(["VaultHeroCard"]));
jest.mock("@/components/features/home/VitalHeroCard", () => mockModule(["VitalHeroCard"]));
jest.mock("@/components/features/home/VitalHeroSkeleton", () => mockModule(["VitalHeroSkeleton"]));
jest.mock("@/components/features/home/WhatsNewGuideCard", () => mockModule(["WhatsNewGuideCard"]));
jest.mock("@/components/features/home/NotificationOptInCard", () => mockModule(["NotificationOptInCard"]));
jest.mock("@/components/features/momo/MoMoImportStatusCard", () => mockModule(["MoMoImportStatusCard"]));
jest.mock("@/components/features/auth/AuthRecoveryReminder", () => mockModule(["AuthRecoveryReminder"]));
jest.mock("@/components/Card", () => mockModule(["Card"]));
jest.mock("@/components/common/CustomBottomSheet", () => mockModule(["CustomBottomSheet"]));
jest.mock("@/components/feedback/PeriodicFeedbackPromptModal", () => ({ PeriodicFeedbackPromptModal: ({ visible }: { visible: boolean }) => { mockState.feedbackVisible = visible; return null; } }));
jest.mock("@/components/PrimaryButton", () => mockModule(["PrimaryButton"]));
jest.mock("@/components/SecondaryButton", () => mockModule(["SecondaryButton"]));

jest.mock("@/components/features/home/useHomeScreenState", () => ({ useHomeScreenState: () => mockState.home }));
jest.mock("@/stores/notificationsStore", () => ({ useAnnouncementInboxStore: mockStore({ unreadCount: 0, loadedForUserId: "u1", lastError: null, lastFetchedAt: null, refresh: jest.fn() }) }));
jest.mock("@/stores/budgetStore", () => ({ useBudgetStore: mockStore({ queue: null }) }));
jest.mock("@/stores/profileVitalsStore", () => ({ useProfileVitalsStore: mockStore({ refresh: jest.fn() }) }));
jest.mock("@/stores/vaultStore", () => ({ useVaultStore: mockStore({ lastError: null }) }));
jest.mock("@/contexts/TourContext", () => ({ useTourContext: () => ({ startActiveOnboardingIfEligible: jest.fn(), onboardingLoaded: true, activeOnboardingState: "state_2", state1Status: "completed", state2Status: "completed", isTourActive: mockState.tour }) }));
jest.mock("@/contexts/UpdateCheckContext", () => ({ useUpdateCheckContext: () => ({ check: jest.fn(), canUseApp: true }) }));
jest.mock("@/hooks/useWhatsNew", () => ({ useWhatsNew: (args: any) => { mockState.whatsNewArgs = args; return { ready: mockState.whatsNewReady, entry: null, display: null }; } }));
jest.mock("@/hooks/useAppToast", () => ({ useAppToast: () => ({ showError: jest.fn(), showSuccess: jest.fn() }) }));
jest.mock("@/hooks/useConnectivity", () => ({ useConnectivity: () => ({ isConnected: mockState.connected }) }));
jest.mock("@/hooks/usePeriodicFeedbackPrompt", () => ({ usePeriodicFeedbackPrompt: () => ({ modalVisible: mockState.feedbackDue }) }));
jest.mock("@/hooks/useStoreReviewPrompt", () => ({ useStoreReviewPrompt: jest.fn() }));
jest.mock("@/hooks/useHomeVisitSummary", () => ({ useHomeVisitSummary: () => null }));
jest.mock("@/hooks/useVariableIncome", () => ({ useVariableIncome: () => ({ current: mockState.variableMonth }) }));
jest.mock("@/components/features/budget/usePaymentEditor", () => ({ usePaymentEditor: () => ({ add: jest.fn(), sheets: null }) }));
jest.mock("@/components/features/budget/VariableIncomeCard", () => mockModule(["VariableIncomeCard"]));
jest.mock("@/hooks/useTourScrollRef", () => ({ useTourScrollRef: () => ({ setScrollRef: jest.fn() }) }));
jest.mock("@/services/notifications", () => ({ completeNotificationGate: jest.fn(), enablePushNotifications: jest.fn(), shouldShowNotificationPermissionGate: () => Promise.resolve(true) }));
jest.mock("@/utils/momoImportIntro", () => ({ markMomoImportHomeIntroSeen: jest.fn(), readMomoImportHomeIntroSeen: () => Promise.resolve(true), readMomoImportIntroPending: () => Promise.resolve(null), shouldShowMoMoImportIntro: () => false }));
jest.mock("@/utils/personalizationSetupSync", () => ({ readPendingPersonalizationSetup: () => Promise.resolve(null), retryPendingPersonalizationSetup: jest.fn() }));
jest.mock("@/utils/onboardingState", () => ({ getAccountOnboardingRecord: () => Promise.resolve({}), retryPendingVitalsSkipSync: jest.fn() }));

// A static render is enough: both decisions below are made during render.
function renderHome(home: Record<string, unknown> = {}) {
  mockState.home = {
    user: { id: "u1" }, authLoading: false, isHomeLoading: false, setupCompleted: true,
    budgetLoadError: false, budgetRemoteError: null, profileLoadError: null,
    budgetState: { cycles: [], transactions: [] }, budgetTotals: null, activeCycleId: null,
    cycleCategories: [], recentExpenses: [], ...home,
  };
  const Screen = require("@/app/(tabs)/(home)/index").default;
  return renderToStaticMarkup(React.createElement(Screen));
}

beforeAll(() => {
  // Stubbed host elements make react-dom warn about unknown tags and props.
  jest.spyOn(console, "error").mockImplementation(() => {});
});
beforeEach(() => {
  Object.assign(mockState, { whatsNewReady: true, whatsNewArgs: null, tour: false, connected: true, feedbackVisible: null, feedbackDue: true, paid: false, variableMonth: null });
});

it("shows the feedback prompt first and holds What\u2019s New behind it", () => {
  renderHome();
  expect(mockState.feedbackVisible).toBe(true);
  expect(mockState.whatsNewArgs?.suppressCard).toBe(true);
});

it.each([
  ["a profile load error", { profileLoadError: "failed" }, {}],
  ["being offline", {}, { connected: false }],
  ["a running tour", {}, { tour: true }],
])("holds the prompts during %s", (_name, home, state) => {
  Object.assign(mockState, state);
  renderHome(home);
  expect(mockState.feedbackVisible).toBe(false);
  expect(mockState.whatsNewArgs?.suppressCard).toBe(true);
});

it.each([
  ["2000-01-31", true],
  ["2999-01-31", false],
])("offers a new cycle only when the cycle ending %s is over", (endDate, shown) => {
  const html = renderHome({ activeCycleId: "c1", budgetState: { cycles: [{ id: "c1", endDate }], transactions: [] } });
  expect(html.includes("Your budget cycle ended")).toBe(shown);
});

it.each([
  ["shows a free account its tip", {}, true],
  ["leaves a paid account's tip to Budget", { paid: true }, false],
  ["holds the tip behind the feedback prompt", { feedbackDue: true }, false],
])("%s", (_name, state, shown) => {
  Object.assign(mockState, { feedbackDue: false }, state);
  expect(renderHome().includes("Smart tip")).toBe(shown);
});

it.each([
  ["the payments card when pay varies", {}, true],
  ["the salary card on fixed pay", null, false],
])("shows %s", (_name, variableMonth, varies) => {
  Object.assign(mockState, { variableMonth });
  const html = renderHome().toLowerCase();
  expect(html.includes("variableincomecard")).toBe(varies);
  expect(html.includes("vitalherocard")).toBe(!varies);
});
