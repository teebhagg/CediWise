export type ExportOwnerGuardInput = {
  /** "local": rows came from the on-device ledger; "server": rows were loaded from the backend. */
  source: "local" | "server";
  ownerId: string;
  /** Signed-in user id from local auth state. Must not hit the network. */
  currentUserId: () => string | null;
  /** Server-side owner check; needs connectivity. Used only for server-loaded exports. */
  verifyServerOwner: (userId: string) => Promise<void>;
};

const ACCOUNT_CHANGED_MESSAGE = "Your account changed. Reload expenses to continue.";

/**
 * Returns the ownership check run before an export is saved or shared.
 * Local-ledger exports are checked against the signed-in user on the device so
 * they still share while offline; the account-switch guard in the screen
 * invalidates the export on any generation change.
 */
export function createExportOwnerGuard(input: ExportOwnerGuardInput): () => Promise<void> {
  return async () => {
    if (input.source === "local") {
      if (input.currentUserId() !== input.ownerId) throw new Error(ACCOUNT_CHANGED_MESSAGE);
      return;
    }
    await input.verifyServerOwner(input.ownerId);
  };
}
