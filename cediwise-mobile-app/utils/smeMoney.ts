// At 2^45, JS Number spacing is below half a pesewa, so two-decimal amounts
// remain cent-round-trippable through JSON/PostgREST and ledger exports.
export const SME_MAX_TRANSACTION_AMOUNT = 35_184_372_088_832;
