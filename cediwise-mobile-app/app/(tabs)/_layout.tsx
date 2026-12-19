import { CustomTabBar } from "@/components/CustomTabBar";
// import { UpdateDialog } from '@/components/UpdateDialog';
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { BookOpen, BriefcaseBusiness, Wallet, Zap } from "lucide-react-native";
import { Platform, View, useWindowDimensions } from "react-native";
import { TourZone } from "react-native-lumen";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const TAB_TINT = "#22C55E";
const TAB_COUNT = 4;
const BUDGET_TAB_INDEX = 1;

/**
 * iOS: system tab bar (UITabBarController) with SF Symbols. Home is a nested native Stack
 * group so its screen gets a native large title. The onboarding tour step that points at
 * the Budget tab can't wrap a native tab item, so an invisible anchor is laid over it.
 */
function IOSNativeTabs() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const slot = width / TAB_COUNT;

  // Pushed screens hide the bar natively (patches/react-native-screens).

  return (
    <>
      <NativeTabs tintColor={TAB_TINT} blurEffect="systemChromeMaterialDark">
        <NativeTabs.Trigger name="(home)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="wallet.pass.fill" />
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(budget)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="bolt.fill" />
          <NativeTabs.Trigger.Label>Budget</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(learn)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="book.fill" />
          <NativeTabs.Trigger.Label>Learn</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(business)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="briefcase.fill" />
          <NativeTabs.Trigger.Label>Business</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      <View
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        style={{
          position: "absolute",
          left: slot * BUDGET_TAB_INDEX + slot / 2 - 14,
          bottom: insets.bottom + 18,
        }}>
        <TourZone
          stepKey="state1-home-budget-tab"
          name="Budget lives here"
          description="This tab is where CediWise turns your payday into a working budget and helps you manage it over time."
          shape="circle"
          zoneStyle={{ padding: 16 }}>
          <View collapsable={false} style={{ width: 28, height: 28 }} />
        </TourZone>
      </View>
    </>
  );
}

function ClassicTabs() {
  return (
    <Tabs
      tabBar={(props) => {
        // Screens pushed inside a tab cover the bar, as they did on the root stack.
        const nested = props.state.routes[props.state.index]?.state;
        return (nested?.index ?? 0) > 0 ? null : <CustomTabBar {...props} />;
      }}
      screenOptions={{
        headerShown: false,
      }}>
      <Tabs.Screen
        name="(home)"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => (
            <Wallet color={color as string} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(budget)"
        options={{
          title: "Budget",
          tabBarIcon: ({ color, size }) => (
            <Zap color={color as string} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(learn)"
        options={{
          title: "Learn",
          tabBarIcon: ({ color, size }) => (
            <BookOpen color={color as string} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(business)"
        options={{
          title: "Business",
          tabBarIcon: ({ color, size }) => (
            <BriefcaseBusiness color={color as string} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}

export default function TabLayout() {
  return (
    <>
      {Platform.OS === "ios" ? <IOSNativeTabs /> : <ClassicTabs />}
      {/* {showUpdateDialog && updateInfo && (
                <UpdateDialog
                    visible={showUpdateDialog}
                    updateInfo={updateInfo}
                    onClose={dismiss}
                />
            )} */}
    </>
  );
}
