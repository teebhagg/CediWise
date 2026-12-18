import { loadBudgetBatchDrafts, loadBudgetQueue } from "./budgetStorage";
import { loadEditConflicts } from "./editConflicts";
import { loadOutboxQueue } from "./offlineOutbox";
import { listQuarantined } from "./quarantine";
import type { SignOutRisk } from "./signOutWarning";
import { countStoredSMEDraftsForSignOut, loadSMEQueue } from "./smeStorage";

export async function readSignOutRisk(userId: string): Promise<SignOutRisk | null> {
  try {
    // Loading the budget queue first folds any legacy entries into the shared outbox.
    await loadBudgetQueue(userId);
    const [outbox, sme, drafts, conflicts, smeDraftCount] = await Promise.all([
      loadOutboxQueue(userId),
      loadSMEQueue(userId),
      loadBudgetBatchDrafts(userId),
      loadEditConflicts(userId),
      countStoredSMEDraftsForSignOut(userId),
    ]);
    // Counted after the loads above, which are what set unreadable data aside.
    const unreadable = (await listQuarantined(userId)).length;
    return {
      unreadable,
      unsynced: outbox.items.length + sme.items.length + conflicts.length,
      drafts: drafts.length + smeDraftCount,
    };
  } catch {
    return null;
  }
}
