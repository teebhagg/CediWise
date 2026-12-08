import { readFileSync } from "fs";
import { join } from "path";

const mockEmit = jest.fn();
jest.mock("react-native", () => ({ DeviceEventEmitter: { emit: mockEmit } }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) },
}));

const { createEmptyQueue, pauseBudgetEmits, saveBudgetQueue } =
  require("../budgetStorage") as typeof import("../budgetStorage");

describe("pauseBudgetEmits", () => {
  beforeEach(() => mockEmit.mockClear());

  it("holds change events for the user, then announces once on resume", async () => {
    const resume = pauseBudgetEmits("u");
    await saveBudgetQueue(createEmptyQueue("u"));
    await saveBudgetQueue(createEmptyQueue("u"));
    expect(mockEmit).not.toHaveBeenCalled();

    resume();
    expect(mockEmit).toHaveBeenCalledTimes(1);
  });

  it("only announces on the first resume and emits normally afterwards", async () => {
    const resume = pauseBudgetEmits("u");
    resume();
    resume();
    expect(mockEmit).toHaveBeenCalledTimes(1);

    await saveBudgetQueue(createEmptyQueue("u"));
    expect(mockEmit).toHaveBeenCalledTimes(2);
  });

  it("does not hold events for another user", async () => {
    const resume = pauseBudgetEmits("u");
    await saveBudgetQueue(createEmptyQueue("other"));
    expect(mockEmit).toHaveBeenCalledTimes(1);
    resume();
  });

  it("is always released by the setup wizard", () => {
    const wizard = readFileSync(join(__dirname, "../../app/vitals/index.tsx"), "utf8");
    expect(wizard).toContain("pauseBudgetEmits(user.id)");
    expect(wizard).toMatch(/} finally {\s+resumeBudgetEmits\(\);/);
  });
});
