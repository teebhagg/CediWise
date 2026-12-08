import * as React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

import { toUserFacingMessage } from "@/utils/plainErrorMessage";
import { reportError } from "@/utils/telemetry";

type Props = { children: React.ReactNode };
type State = { hasError: boolean; error: Error | null };

/**
 * Catches JS errors in the tree so the app shows a message instead of closing.
 * Helps debug production crashes (e.g. missing env, native module issues).
 */
export class RootErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    reportError(error, {
      feature: "app",
      operation: "root_error_boundary",
      extra: {
        componentStack: errorInfo.componentStack ?? "",
      },
    });
    if (__DEV__) {
      console.error(
        "RootErrorBoundary caught:",
        error,
        errorInfo.componentStack,
      );
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError && this.state.error) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message} selectable>
            {toUserFacingMessage(this.state.error)}
          </Text>
          {__DEV__ && this.state.error.stack ? (
            <Text style={styles.stack} selectable>
              {this.state.error.stack}
            </Text>
          ) : null}
          <Pressable
            onPress={this.handleRetry}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
            ]}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  title: {
    color: "#E5E7EB",
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 8,
  },
  message: {
    color: "#9CA3AF",
    fontSize: 14,
    textAlign: "center",
  },
  stack: {
    color: "#6B7280",
    fontSize: 11,
    marginTop: 16,
    textAlign: "left",
  },
  retryButton: {
    marginTop: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "#10b981",
    borderRadius: 9999,
  },
  retryButtonPressed: {
    opacity: 0.8,
  },
  retryButtonText: {
    color: "#020617",
    fontSize: 16,
    fontWeight: "600",
  },
});
