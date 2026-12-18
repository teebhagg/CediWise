import { readSignOutRisk } from "../readSignOutRisk";
import { loadBudgetBatchDrafts, loadBudgetQueue } from "../budgetStorage";
import { loadOutboxQueue } from "../offlineOutbox";
import { loadEditConflicts } from "../editConflicts";
import { listQuarantined } from "../quarantine";
import { countStoredSMEDraftsForSignOut, loadSMEQueue } from "../smeStorage";

jest.mock("../budgetStorage", () => ({
  loadBudgetQueue: jest.fn(),
  loadBudgetBatchDrafts: jest.fn(),
}));
jest.mock("../offlineOutbox", () => ({ loadOutboxQueue: jest.fn() }));
jest.mock("../quarantine", () => ({ listQuarantined: jest.fn() }));
jest.mock("../editConflicts", () => ({ loadEditConflicts: jest.fn() }));
jest.mock("../smeStorage", () => ({
  loadSMEQueue: jest.fn(),
  countStoredSMEDraftsForSignOut: jest.fn(),
}));

describe("readSignOutRisk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (loadBudgetQueue as jest.Mock).mockResolvedValue({ items: [] });
    (loadOutboxQueue as jest.Mock).mockResolvedValue({ items: [] });
    (loadSMEQueue as jest.Mock).mockResolvedValue({ items: [] });
    (loadBudgetBatchDrafts as jest.Mock).mockResolvedValue([]);
    (loadEditConflicts as jest.Mock).mockResolvedValue([]);
    (listQuarantined as jest.Mock).mockResolvedValue([]);
    (countStoredSMEDraftsForSignOut as jest.Mock).mockResolvedValue(0);
  });

  it("includes durable SME batch drafts in the sign-out draft count", async () => {
    (countStoredSMEDraftsForSignOut as jest.Mock).mockResolvedValue(2);

    await expect(readSignOutRisk("user-a")).resolves.toEqual({ unsynced: 0, drafts: 2, unreadable: 0 });
  });

  it("counts literacy progress mutations from the shared outbox as unsynced", async () => {
    (loadOutboxQueue as jest.Mock).mockResolvedValue({
      items: [{ id: "lesson-1", domain: "literacy_progress", userId: "user-a" }],
    });

    await expect(readSignOutRisk("user-a")).resolves.toEqual({ unsynced: 1, drafts: 0, unreadable: 0 });
  });

  it("counts unreadable copies, including ones set aside by this read", async () => {
    let copies: string[] = [];
    (loadSMEQueue as jest.Mock).mockImplementation(async () => {
      copies = ["copy"];
      return { items: [] };
    });
    (listQuarantined as jest.Mock).mockImplementation(async () => copies);

    await expect(readSignOutRisk("user-a")).resolves.toEqual({ unsynced: 0, drafts: 0, unreadable: 1 });
  });

  it("does not report zero risk when SME draft storage cannot be verified", async () => {
    (countStoredSMEDraftsForSignOut as jest.Mock).mockRejectedValue(new Error("corrupt SME state"));

    await expect(readSignOutRisk("user-a")).resolves.toBeNull();
  });
});
