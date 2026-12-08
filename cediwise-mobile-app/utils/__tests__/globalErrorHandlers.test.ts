import { installGlobalErrorHandlers } from "../globalErrorHandlers";

type Handler = (error: unknown, isFatal?: boolean) => void;

function setup() {
  const previous = jest.fn<void, [unknown, boolean?]>();
  const errorUtils = {
    getGlobalHandler: () => previous as unknown as Handler,
    setGlobalHandler: jest.fn(),
  };
  const report = jest.fn();
  let onUnhandled: ((id: number, rejection: unknown) => void) | undefined;
  const enableRejectionTracking = jest.fn((options: { onUnhandled: (id: number, rejection: unknown) => void }) => {
    onUnhandled = options.onUnhandled;
  });
  const warn = jest.fn();
  installGlobalErrorHandlers({ errorUtils, enableRejectionTracking, report, warn, isDev: false });
  const handler = errorUtils.setGlobalHandler.mock.calls[0][0] as Handler;
  return { previous, report, handler, enableRejectionTracking, getOnUnhandled: () => onUnhandled, warn };
}

describe("installGlobalErrorHandlers", () => {
  it("reports a non-fatal uncaught error and does not rethrow it in release", () => {
    const { previous, report, handler } = setup();
    const error = new Error("boom");

    handler(error, false);

    expect(report).toHaveBeenCalledWith(error, expect.objectContaining({
      operation: "uncaught_error",
      extra: { isFatal: false },
    }));
    expect(previous).not.toHaveBeenCalled();
  });

  it("reports a fatal uncaught error and passes it to the previous handler", () => {
    const { previous, report, handler } = setup();
    const error = new Error("fatal");

    handler(error, true);

    expect(report).toHaveBeenCalledWith(error, expect.objectContaining({
      extra: { isFatal: true },
    }));
    expect(previous).toHaveBeenCalledWith(error, true);
  });

  it("reports unhandled promise rejections, wrapping non-Error values", () => {
    const { report, enableRejectionTracking, getOnUnhandled } = setup();

    expect(enableRejectionTracking).toHaveBeenCalledWith(expect.objectContaining({ allRejections: true }));
    getOnUnhandled()?.(7, "network went away");

    expect(report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      operation: "unhandled_rejection",
    }));
    const reported = report.mock.calls[0][0] as Error;
    expect(reported.message).toBe("network went away");
  });

  it("never throws while reporting fails", () => {
    const errorUtils = {
      getGlobalHandler: () => undefined,
      setGlobalHandler: jest.fn(),
    };
    const report = jest.fn(() => { throw new Error("sentry down"); });
    installGlobalErrorHandlers({
      errorUtils,
      enableRejectionTracking: jest.fn(),
      report,
      warn: jest.fn(),
      isDev: false,
    });
    const handler = errorUtils.setGlobalHandler.mock.calls[0][0] as Handler;

    expect(() => handler(new Error("x"), false)).not.toThrow();
  });
});
