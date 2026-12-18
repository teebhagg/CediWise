import * as React from "react";

import { ErrorScreen } from "@/components/ErrorScreen";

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
      // No navigation here: the router may be what failed.
      return (
        <ErrorScreen
          title="CediWise hit a problem"
          message="Tap Try again. If it keeps happening, close the app and open it again."
          detail={this.state.error.stack}
          actions={[{ label: "Try again", onPress: this.handleRetry }]}
        />
      );
    }
    return this.props.children;
  }
}
