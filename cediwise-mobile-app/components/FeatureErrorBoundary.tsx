import * as React from "react";
import { router } from "expo-router";

import { ErrorScreen } from "@/components/ErrorScreen";

import { reportError, type ReportErrorContext } from "@/utils/telemetry";

type Props = {
  children: React.ReactNode;
  /** Sentry / `reportError` feature tag (e.g. `literacy`, `budget`, `vault`, `sme`). */
  feature: ReportErrorContext["feature"];
  /** Short heading shown in the fallback UI. */
  title?: string;
  /** One line of context under the title. */
  description?: string;
};

type State = { hasError: boolean; error: Error | null };

/**
 * Isolates subtree failures: shows in-app recovery UI and reports to Sentry with a `feature` tag.
 * Aligns visually with `RootErrorBoundary` (dark shell, emerald retry).
 */
export class FeatureErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    reportError(error, {
      feature: this.props.feature,
      operation: "feature_error_boundary",
      extra: {
        componentStack: errorInfo.componentStack ?? "",
      },
    });
    if (__DEV__) {
      console.error(
        `[FeatureErrorBoundary:${this.props.feature}]`,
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
      // No state reset here: that redraws the broken screen first. Leaving unmounts this boundary.
      const leave = (path: "/" | "/feedback") => router.replace(path);
      return (
        <ErrorScreen
          title={this.props.title ?? "This screen hit a problem"}
          message={this.props.description ?? "Try again. If it keeps happening, go to Home and tell us what you were doing."}
          detail={this.state.error.stack}
          actions={[
            { label: "Try again", onPress: this.handleRetry },
            { label: "Go to Home", onPress: () => leave("/") },
            { label: "Report a problem", onPress: () => leave("/feedback") },
          ]}
        />
      );
    }
    return this.props.children;
  }
}
