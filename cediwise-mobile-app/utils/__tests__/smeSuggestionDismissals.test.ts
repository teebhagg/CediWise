import AsyncStorage from "@react-native-async-storage/async-storage";

import { dismissPattern, loadDismissals, sanitiseDismissals } from "@/utils/smeSuggestionDismissals";

describe("sanitiseDismissals", () => {
  it("keeps well-formed entries only", () => {
    expect(
      sanitiseDismissals({ "expense:coke crates": "2027-01-16", bad: "tomorrow", "": "2027-01-01", n: 5 }),
    ).toEqual({ "expense:coke crates": "2027-01-16" });
  });

  it.each([null, "text", [1, 2]])("returns {} for %j", (raw) => {
    expect(sanitiseDismissals(raw)).toEqual({});
  });
});

describe("dismissPattern and loadDismissals", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("hides a pattern for 30 days and persists it", async () => {
    const next = await dismissPattern({}, "expense:coke crates", "2026-12-17");
    expect(next).toEqual({ "expense:coke crates": "2027-01-16" });
    expect(await loadDismissals()).toEqual({ "expense:coke crates": "2027-01-16" });
  });

  it("ignores corrupt stored JSON", async () => {
    await AsyncStorage.setItem("sme_suggestion_dismissals", "{not json");
    expect(await loadDismissals()).toEqual({});
  });
});
