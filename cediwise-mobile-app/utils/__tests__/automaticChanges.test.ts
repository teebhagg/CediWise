import type { CycleRollover } from "../budgetCycleAutoRollover";
import { listAutomaticChanges, unseenChanges } from "../automaticChanges";

const now = new Date("2027-01-02T09:00:00Z");
const moved = (over: Partial<CycleRollover> = {}): CycleRollover => ({
  sourceCycleId: "dec", sourceStart: "2026-12-01", sourceEnd: "2026-12-31", amount: 300, nothingLogged: false,
  recordedAt: "2027-01-01T07:00:00Z", undoneAt: null, canUndo: true, ...over,
});
const wifi = { id: "w", name: "Wi-Fi", amount: 199, date: "2027-01-02", loggedAt: "2027-01-02T08:00:00Z", undone: false };
const notice = (rollovers: CycleRollover[], bills = [] as typeof wifi[], seen: string | null = null) =>
  unseenChanges(listAutomaticChanges(rollovers, bills), seen, now);

describe("telling people what was done for them", () => {
  it("says what moved, why, and that no real money moved", () => {
    expect(notice([moved()])).toMatchObject({
      title: "Added ₵300.00 to Savings", body: "Left over from 1 Dec to 31 Dec.",
      note: "This is only a note in your budget. No money left your account.", undo: { kind: "rollover" },
    });
  });

  it("explains a cycle with nothing logged, with nothing to undo", () => {
    expect(notice([moved({ amount: 0, nothingLogged: true, canUndo: false })])).toMatchObject({
      title: "Started a new budget cycle", body: "Nothing was logged from 1 Dec to 31 Dec, so nothing was added to Savings.", note: null, undo: null,
    });
  });

  it("puts several changes in one notice, newest first", () => {
    expect(notice([moved()], [wifi])).toMatchObject({
      title: "2 things were done for you", body: "Logged Wi-Fi, ₵199.00\nAdded ₵300.00 to Savings", undo: null, until: wifi.loggedAt,
    });
  });

  it("stays quiet once seen, once undone, and about old changes", () => {
    expect(notice([moved()], [], "2027-01-01T07:00:00Z")).toBeNull();
    expect(notice([moved({ undoneAt: "2027-01-01T08:00:00Z" })])).toBeNull();
    expect(notice([moved({ recordedAt: "2026-11-01T07:00:00Z" })])).toBeNull();
  });
});
