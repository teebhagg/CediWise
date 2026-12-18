import { useUpdateCheck } from "@/hooks/useUpdateCheck";
import { getUpdateStartupPresentation } from "@/utils/updateStartup";
import { MandatoryUpdateModal } from "@/components/MandatoryUpdateModal";
import React, { ReactNode, createContext, useContext } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

type UpdateCheckContextValue = {
  /** Manually trigger an update check */
  check: () => Promise<boolean>;
  /** False while policy is unresolved or a mandatory update is showing. */
  canUseApp: boolean;
};

const UpdateCheckContext = createContext<UpdateCheckContextValue | undefined>(
  undefined,
);

export function UpdateCheckProvider({ children }: { children: ReactNode }) {
  const {
    check,
    checkAgain,
    checking,
    decisionReady,
    mandatoryVisible,
    releaseNotes,
    releaseVersion,
    storeOpenError,
    openStoreForUpdate,
  } = useUpdateCheck();
  const startupPresentation = getUpdateStartupPresentation(decisionReady);
  const canUseApp = decisionReady && !mandatoryVisible;
  return (
    <UpdateCheckContext.Provider value={{ check, canUseApp }}>
      <View style={styles.root}>
        <View
          style={styles.navigation}
          accessibilityElementsHidden={startupPresentation.blockNavigation}
          importantForAccessibility={startupPresentation.blockNavigation ? "no-hide-descendants" : "auto"}
        >
          {startupPresentation.mountNavigation ? children : null}
        </View>
        {startupPresentation.blockNavigation ? (
          <View
            style={styles.checking}
            pointerEvents="auto"
            accessibilityViewIsModal
            accessibilityLabel="Checking for required app updates"
          >
            <ActivityIndicator color="#34D399" accessibilityLabel="Checking for app updates" />
          </View>
        ) : null}
      </View>
      <MandatoryUpdateModal
        visible={mandatoryVisible}
        checking={checking}
        releaseNotes={releaseNotes}
        version={releaseVersion}
        storeOpenError={storeOpenError}
        onCheckAgain={checkAgain}
        onUpdatePress={openStoreForUpdate}
      />
    </UpdateCheckContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  navigation: { flex: 1 },
  checking: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000",
    zIndex: 10,
    elevation: 10,
  },
});

export function useUpdateCheckContext(): UpdateCheckContextValue {
  const ctx = useContext(UpdateCheckContext);
  if (!ctx) {
    throw new Error(
      "useUpdateCheckContext must be used within UpdateCheckProvider",
    );
  }
  return ctx;
}
