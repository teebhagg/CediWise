import { didSMEVatInputsChange, isUnchangedSMELegacyAmount } from "@/utils/smeLegacyEdit";

const legacy = { amount: 10.999, vatApplicable: true };

describe("SME legacy transaction corrections", () => {
  it("allows unchanged historical sub-pesewa amount only when VAT applicability is unchanged", () => {
    expect(isUnchangedSMELegacyAmount("10.999", legacy, true)).toBe(true);
    expect(isUnchangedSMELegacyAmount("10.999", legacy, false)).toBe(false);
    expect(isUnchangedSMELegacyAmount("11.00", legacy, true)).toBe(false);
  });

  it("keeps historical VAT unless amount or VAT applicability changes", () => {
    expect(didSMEVatInputsChange(legacy, {})).toBe(false);
    expect(didSMEVatInputsChange(legacy, { amount: legacy.amount })).toBe(false);
    expect(didSMEVatInputsChange(legacy, { vatApplicable: true })).toBe(false);
    expect(didSMEVatInputsChange(legacy, { amount: 11 })).toBe(true);
    expect(didSMEVatInputsChange(legacy, { vatApplicable: false })).toBe(true);
  });
});
