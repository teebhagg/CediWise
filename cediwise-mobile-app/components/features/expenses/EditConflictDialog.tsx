import { useCallback, useEffect, useRef, useState } from "react";
import { GitCompare } from "lucide-react-native";
import { Text } from "react-native";

import { AppDialog } from "@/components/AppDialog";
import { useAppToast } from "@/hooks/useAppToast";
import type { BudgetTransaction } from "@/types/budget";
import { readBudgetHistoryRows } from "@/utils/budgetHistoryApi";
import { dropEditConflict, loadEditConflicts, subscribeEditConflicts, type EditConflict, type EditConflictVersion } from "@/utils/editConflicts";
import { formatCurrency } from "@/utils/formatCurrency";
import { editConflictCopy } from "@/utils/editConflictCopy";
import { runConflictResolutionAction, type ConflictResolutionResult } from "@/utils/editConflictResolution";
import { useBudgetStore } from "@/stores/budgetStore";

type Props = {
  userId: string | undefined;
  categoryName: (transaction: BudgetTransaction) => string;
  onUseMine: (current: BudgetTransaction, mine: EditConflictVersion) => Promise<ConflictResolutionResult>;
  onDeleteAnyway: (current: BudgetTransaction) => Promise<ConflictResolutionResult>;
  onResolved: () => void;
};

/** Asks what to keep when an edit or delete was refused because the expense changed elsewhere. */
export function EditConflictDialog({ userId, categoryName, onUseMine, onDeleteAnyway, onResolved }: Props) {
  const { showInfo } = useAppToast();
  // The toast helpers are new on every render; a ref keeps them out of the effect.
  const showInfoRef = useRef(showInfo);
  showInfoRef.current = showInfo;
  const [conflict, setConflict] = useState<EditConflict | null>(null);
  const [theirs, setTheirs] = useState<BudgetTransaction | null>(null);
  const [deferred, setDeferred] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => subscribeEditConflicts(() => setVersion((current) => current + 1)), []);

  useEffect(() => {
    let active = true;
    setConflict(null);
    setTheirs(null);
    if (!userId) return;
    void (async () => {
      const next = (await loadEditConflicts(userId)).find((item) => !deferred.has(item.recordId));
      if (!next || !active) return;
      let current: BudgetTransaction | undefined;
      try {
        current = (await readBudgetHistoryRows(userId, [next.recordId]))[0];
      } catch {
        return; // Offline: ask once the server version can be shown.
      }
      if (!active) return;
      if (!current) {
        await dropEditConflict(userId, next.recordId);
        // A deleted expense that is already gone needs no message.
        if (!next.deleted) showInfoRef.current("Expense no longer available", "It was removed elsewhere, so your edit was discarded.");
        return;
      }
      setConflict(next);
      setTheirs(current);
    })();
    return () => { active = false; };
  }, [userId, version, deferred]);

  const resolve = useCallback(async (useMine: boolean) => {
    if (!userId || !conflict || !theirs || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      // Keep the saved edit until its replacement is written.
      const outcome = await runConflictResolutionAction(
        () => !useMine
          ? Promise.resolve(undefined)
          : conflict.deleted ? onDeleteAnyway(theirs) : onUseMine(theirs, conflict.mine),
        () => dropEditConflict(userId, conflict.recordId),
        onResolved,
        useMine ? async () => {
          const store = useBudgetStore.getState();
          await store.reload();
          const refreshed = useBudgetStore.getState();
          if (refreshed.userId !== userId || refreshed.loadError || refreshed.state?.userId !== userId) {
            throw new Error("Couldn't refresh your budget. Please try again.");
          }
        } : undefined,
      );
      if (outcome.kind === "failed") {
        setFailure(outcome.message);
      } else if (outcome.kind === "queued") {
        // The mutation is durably queued; close this decision to avoid adding it twice.
        showInfoRef.current("Saved on this phone", "Your choice will sync when the connection is available.");
      }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : (conflict.deleted ? "Could not delete. Try again." : "Could not save your version. Try again."));
      onResolved();
    } finally {
      setBusy(false);
    }
  }, [userId, conflict, theirs, busy, onUseMine, onDeleteAnyway, onResolved]);

  // Keep the dialog mounted and toggle `visible`, as ConfirmModal does: mounting the
  // native sheet host mid-screen clipped the expense list behind it on iOS.
  const open = Boolean(conflict && theirs);
  const describe = (row: BudgetTransaction) =>
    `₵${formatCurrency(row.amount)} · ${categoryName(row)}${row.note ? ` · ${row.note}` : ""}`;
  const copy = editConflictCopy({
    deleted: Boolean(conflict?.deleted),
    current: theirs ? describe(theirs) : "",
    yours: conflict && !conflict.deleted && theirs ? describe({ ...theirs, ...conflict.mine }) : undefined,
  });

  return (
    <AppDialog
      visible={open}
      onOpenChange={() => {}}
      // Closing is not a choice: ask again next time the screen opens.
      onDismiss={() => {
        if (conflict) setDeferred((current) => new Set(current).add(conflict.recordId));
      }}
      icon={<GitCompare size={22} color="#FBBF24" />}
      title={copy.title}
      description={!conflict || !theirs ? undefined : copy.description}
      primaryLabel={copy.primaryLabel}
      primaryButtonClassName={conflict?.deleted ? "bg-red-500" : undefined}
      primaryLabelClassName={conflict?.deleted ? "text-white" : undefined}
      onPrimary={() => resolve(true)}
      secondaryLabel={copy.secondaryLabel}
      onSecondary={() => { void resolve(false); }}
      loading={busy}
    >
      {failure ? <Text accessibilityRole="alert" className="text-sm leading-5 text-red-300">{failure}</Text> : null}
    </AppDialog>
  );
}
