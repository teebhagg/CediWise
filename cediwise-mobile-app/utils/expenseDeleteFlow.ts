type DeleteResult = { syncError?: string; retryable?: boolean } | undefined | void;

export type ExpenseDeleteSteps<T> = {
  /** Closes the confirm. Runs first so the sheet never waits on the network. */
  close: () => void;
  remove: (tx: T) => Promise<DeleteResult>;
  refresh: () => void;
  onError: (message: string) => void;
  /** The delete is saved on this device and waits to sync; it is not a failure. */
  onQueued?: (message: string) => void;
  onSuccess: () => void;
};

/**
 * Runs a confirmed expense delete. The confirm closes immediately, so an offline
 * delete (which waits for the network before it returns) does not leave the sheet
 * open with no feedback. Failures are reported through `onError`.
 */
export async function confirmExpenseDelete<T>(tx: T, steps: ExpenseDeleteSteps<T>): Promise<void> {
  steps.close();
  let result: DeleteResult;
  try {
    result = await steps.remove(tx);
  } catch (error) {
    // A failed delete must stay visible: the row stays in the list and the error is shown.
    steps.onError(error instanceof Error ? error.message : "Delete failed. Try again.");
    return;
  }
  steps.refresh();
  if (result?.syncError) {
    if (result.retryable && steps.onQueued) steps.onQueued(result.syncError);
    else steps.onError(result.syncError);
    return;
  }
  steps.onSuccess();
}
