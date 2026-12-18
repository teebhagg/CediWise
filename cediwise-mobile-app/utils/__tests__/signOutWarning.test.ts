import { describeSignOutRisk } from "../signOutWarning";

describe("sign-out warning", () => {
  it("says nothing when everything is synced", () => {
    expect(describeSignOutRisk({ unsynced: 0, drafts: 0, unreadable: 0 })).toBeNull();
  });

  it("counts unsynced changes and drafts that sign-out will delete", () => {
    expect(describeSignOutRisk({ unsynced: 1, drafts: 0, unreadable: 0 })).toBe(
      "1 change hasn't synced yet. Signing out deletes it from this phone for good. Connect to the internet and let it sync first.",
    );
    expect(describeSignOutRisk({ unsynced: 2, drafts: 3, unreadable: 0 })).toBe(
      "2 changes haven't synced yet and 3 drafts aren't saved. Signing out deletes them from this phone for good. Connect to the internet and let queued changes sync. Save drafts first to keep them.",
    );
    expect(describeSignOutRisk({ unsynced: 0, drafts: 1, unreadable: 0 })).toBe(
      "1 draft isn't saved. Signing out deletes it from this phone for good. Save it first to keep it.",
    );
  });

  it("warns that sign-out deletes the only copy of unreadable data", () => {
    const only = "Some saved data on this phone couldn't be read. Signing out deletes the only copy.";
    expect(describeSignOutRisk({ unsynced: 0, drafts: 0, unreadable: 1 })).toBe(only);
    expect(describeSignOutRisk({ unsynced: 1, drafts: 0, unreadable: 2 })).toMatch(/1 change hasn't synced.*only copy\./);
  });

  it("still warns when the phone's queue cannot be read", () => {
    expect(describeSignOutRisk(null)).toMatch(/couldn't check/i);
  });
});
