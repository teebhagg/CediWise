import { resolveSMETransactionDefaults, resolveSMETransactionEditState } from "../smeTransactionDefaults";

describe("resolveSMETransactionDefaults", () => {
  it("uses an explicit Expense route instead of a remembered Income type", () => {
    expect(
      resolveSMETransactionDefaults({
        isEditing: false,
        routeType: "expense",
        lastUsedType: "income",
      }),
    ).toEqual({ transactionType: "expense", useLastUsedDefaults: false });
  });

  it("uses an explicit Income route instead of a remembered Expense type", () => {
    expect(
      resolveSMETransactionDefaults({
        isEditing: false,
        routeType: "income",
        lastUsedType: "expense",
      }),
    ).toEqual({ transactionType: "income", useLastUsedDefaults: false });
  });

  it("keeps the edited transaction type ahead of route and remembered values", () => {
    expect(
      resolveSMETransactionDefaults({
        isEditing: true,
        editingType: "expense",
        routeType: "income",
        lastUsedType: "income",
      }),
    ).toEqual({ transactionType: "expense", useLastUsedDefaults: false });
  });

  it("uses remembered defaults only when there is no edit or valid route type", () => {
    expect(
      resolveSMETransactionDefaults({
        isEditing: false,
        lastUsedType: "income",
      }),
    ).toEqual({ transactionType: "income", useLastUsedDefaults: true });

    expect(
      resolveSMETransactionDefaults({
        isEditing: false,
        routeType: "invalid",
        lastUsedType: "income",
      }),
    ).toEqual({ transactionType: "income", useLastUsedDefaults: true });
  });

  it("defaults to Expense when neither route nor memory supplies a type", () => {
    expect(
      resolveSMETransactionDefaults({ isEditing: false }),
    ).toEqual({ transactionType: "expense", useLastUsedDefaults: true });
  });
});

describe("resolveSMETransactionEditState", () => {
  it("never turns a missing edit target into a create form", () => {
    expect(resolveSMETransactionEditState("tx-1", false, false)).toBe("unavailable");
    expect(resolveSMETransactionEditState("tx-1", false, true)).toBe("loading");
    expect(resolveSMETransactionEditState("tx-1", true, false)).toBe("editing");
    expect(resolveSMETransactionEditState(undefined, false, false)).toBe("create");
  });
});
