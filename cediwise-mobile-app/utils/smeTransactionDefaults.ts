import type { TransactionType } from "@/types/sme";

type SMETransactionDefaultsInput = {
  isEditing: boolean;
  editingType?: TransactionType | null;
  routeType?: unknown;
  lastUsedType?: TransactionType | null;
};

export type SMETransactionEditState = "create" | "loading" | "editing" | "unavailable";

export function resolveSMETransactionEditState(
  editId: string | null | undefined,
  transactionFound: boolean,
  isLoading: boolean,
): SMETransactionEditState {
  if (!editId) return "create";
  if (transactionFound) return "editing";
  return isLoading ? "loading" : "unavailable";
}

export function resolveSMETransactionDefaults({
  isEditing,
  editingType,
  routeType,
  lastUsedType,
}: SMETransactionDefaultsInput): {
  transactionType: TransactionType;
  useLastUsedDefaults: boolean;
} {
  const explicitRouteType =
    routeType === "income" || routeType === "expense" ? routeType : undefined;
  const useLastUsedDefaults = !isEditing && explicitRouteType === undefined;

  return {
    transactionType:
      editingType ??
      explicitRouteType ??
      (useLastUsedDefaults ? lastUsedType : null) ??
      "expense",
    useLastUsedDefaults,
  };
}
