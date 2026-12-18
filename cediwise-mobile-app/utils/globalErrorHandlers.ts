import type { ReportErrorContext } from "./telemetry";

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

type ErrorUtilsLike = {
  getGlobalHandler: () => GlobalHandler | undefined;
  setGlobalHandler: (handler: GlobalHandler) => void;
};

type RejectionTrackingOptions = {
  allRejections: boolean;
  onHandled?: (id: number) => void;
  onUnhandled: (id: number, rejection: unknown) => void;
};

export type GlobalErrorHandlerDeps = {
  errorUtils: ErrorUtilsLike;
  enableRejectionTracking: (options: RejectionTrackingOptions) => void;
  report: (error: Error, ctx: ReportErrorContext) => void;
  warn: (...args: unknown[]) => void;
  isDev: boolean;
};

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === "string") return new Error(value);
  return new Error("Unhandled promise rejection");
}

/** Reporting must never throw from inside an error handler. */
function safeReport(deps: GlobalErrorHandlerDeps, error: Error, ctx: ReportErrorContext): void {
  try {
    deps.report(error, ctx);
  } catch {
    deps.warn("[globalErrorHandlers] reporting failed");
  }
}

/**
 * Handles errors nothing else caught: uncaught JS errors in event handlers and
 * async work, and promise rejections with no catch. Reports them, keeps
 * non-fatal errors from closing or flashing the app, and leaves fatal errors to
 * the previous handler. Call once at startup.
 */
export function installGlobalErrorHandlers(deps: GlobalErrorHandlerDeps): void {
  const previous = deps.errorUtils.getGlobalHandler();
  deps.errorUtils.setGlobalHandler((error, isFatal = false) => {
    safeReport(deps, toError(error), {
      feature: "app",
      operation: "uncaught_error",
      extra: { isFatal },
    });
    if (isFatal) previous?.(error, true);
    else if (deps.isDev) previous?.(error, false);
  });

  deps.enableRejectionTracking({
    allRejections: true,
    onHandled: () => {},
    onUnhandled: (_id, rejection) => {
      safeReport(deps, toError(rejection), {
        feature: "app",
        operation: "unhandled_rejection",
      });
      if (deps.isDev) deps.warn("[unhandled promise rejection]", rejection);
    },
  });
}

/** Installs the handlers with the React Native globals. Safe to call more than once. */
export function installAppGlobalErrorHandlers(): void {
  const g = globalThis as unknown as {
    ErrorUtils?: ErrorUtilsLike;
    HermesInternal?: { enablePromiseRejectionTracker?: (options: RejectionTrackingOptions) => void };
  };
  if (!g.ErrorUtils) return;
  installGlobalErrorHandlers({
    errorUtils: g.ErrorUtils,
    enableRejectionTracking: (options) => {
      g.HermesInternal?.enablePromiseRejectionTracker?.(options);
    },
    // Loaded lazily so importing this module does not pull in the Sentry SDK.
    report: (error, ctx) => (require("./telemetry") as typeof import("./telemetry")).reportError(error, ctx),
    warn: (...args) => console.warn(...args),
    isDev: __DEV__,
  });
}
