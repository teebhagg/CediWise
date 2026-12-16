import { refreshStaleSyncAreas, staleSyncAreas, syncNoticeCopy } from "../homeSyncNotice";

describe("staleSyncAreas", () => {
  it("lists each stale source once, in a fixed order", () => {
    expect(staleSyncAreas({ budget: true, profile: true, vault: false, updates: true, setup: false, choice: false }))
      .toEqual(["budget", "profile", "updates"]);
  });

  it("is empty when everything loaded", () => {
    expect(staleSyncAreas({ budget: false, profile: false, vault: false, updates: false, setup: false, choice: false })).toEqual([]);
  });
});

describe("syncNoticeCopy", () => {
  it("names the stale areas in one short line", () => {
    expect(syncNoticeCopy(["profile", "vault", "updates"])).toEqual({
      title: "Some data may be out of date",
      detail: "Last loaded values stay visible for profile, Savings Vault and updates.",
    });
  });
});

describe("refreshStaleSyncAreas", () => {
  it("refreshes every stale area together and refreshes each once", async () => {
    const calls: string[] = [];
    const refreshers = {
      budget: jest.fn(async () => { calls.push("budget"); }),
      profile: jest.fn(async () => { calls.push("profile"); }),
      vault: jest.fn(async () => { calls.push("vault"); }),
      updates: jest.fn(async () => { calls.push("updates"); }),
      setup: jest.fn(async () => undefined),
      choice: jest.fn(async () => undefined),
    };
    await refreshStaleSyncAreas(["budget", "profile", "updates"], refreshers);
    expect(refreshers.budget).toHaveBeenCalledTimes(1);
    expect(refreshers.profile).toHaveBeenCalledTimes(1);
    expect(refreshers.updates).toHaveBeenCalledTimes(1);
    expect(refreshers.vault).not.toHaveBeenCalled();
    expect(calls.sort()).toEqual(["budget", "profile", "updates"]);
  });

  it("does not stop when one source fails", async () => {
    const refreshers = {
      budget: jest.fn(async () => { throw new Error("offline"); }),
      profile: jest.fn(async () => undefined),
      vault: jest.fn(async () => undefined),
      updates: jest.fn(async () => undefined),
      setup: jest.fn(async () => undefined),
      choice: jest.fn(async () => undefined),
    };
    await expect(refreshStaleSyncAreas(["budget", "profile"], refreshers)).resolves.toBeUndefined();
    expect(refreshers.profile).toHaveBeenCalledTimes(1);
  });
});

it("folds pending uploads into the same notice", () => {
  const { syncNoticeCopy } = require("@/utils/homeSyncNotice");
  expect(syncNoticeCopy(["setup", "choice"])).toEqual({
    title: "Waiting to sync",
    detail: "Saved on this device and waiting to upload: your setup and your skip choice.",
  });
  expect(syncNoticeCopy(["budget", "setup"]).title).toBe("Some data may be out of date");
});

it("retries a source by itself once per cooldown", () => {
  const { areasDueForRetry } = require("@/utils/homeSyncNotice");
  expect(areasDueForRetry(["profile", "choice"], {}, 1_000)).toEqual(["profile", "choice"]);
  expect(areasDueForRetry(["profile", "choice"], { profile: 1_000 }, 30_000)).toEqual(["choice"]);
  expect(areasDueForRetry(["profile"], { profile: 1_000 }, 61_000)).toEqual(["profile"]);
});
