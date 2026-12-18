import { readFileSync } from "fs";
import { resolve } from "path";
import {
  canonicalizeSmsSender,
  filterMoMoSmsMessages,
  isLikelyMoMoSender,
  isLikelyMoMoSms,
  isMoMoTransactionBody,
  isScanEligibleSender,
  type MoMoSmsMessage,
  isMoMoTransactionBody as isBody,
  resolvePastedSender,
} from "../momoSmsFilters";
import { MOMO_SENDER_ALIASES } from "../../constants/smsImport";
import { buildMoMoImportCandidate } from "../momoImportCandidate";

const MTN_PAYMENT_COMPLETED: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Your payment of GHS 5.00 to ECG PREPAID has been completed at 2026-07-08 14:30:00. Your new balance is GHS 45.50.",
  date: Date.now() - 75_000,
};

const MTN_AIRTIME_PAYMENT: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Your payment of GHS 2.00 to MTN AIRTIME has been completed at 2026-07-08 21:56:07. Your new balance: GHS 20.55. Fee was GHS 0.00 Tax was GHS -. Reference: -. Financial Transaction Id: 85012132862. External Transaction Id: 85012132862.Download the MoMo App",
  date: Date.now() - 70_000,
};

/** Real MTN MoMo Android sender — no space between Mobile and Money. */
const MTN_AIRTIME_MOBILEMONEY_SENDER: MoMoSmsMessage = {
  address: "MobileMoney",
  body: MTN_AIRTIME_PAYMENT.body,
  date: Date.now() - 68_000,
};

const MTN_EXPENSE: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Payment made for GHS 25.00 to KWAME MENSAH. Transaction ID: 51234567890. Fee: GHS 0.00. Available balance: GHS 120.50.",
  date: Date.now() - 60_000,
};

const MTN_INCOME: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Payment received for GHS 100.00 from JOHN DOE. Current balance: GHS 300.00. Transaction ID: 555",
  date: Date.now() - 90_000,
};

const TELECEL_EXPENSE: MoMoSmsMessage = {
  address: "Telecel",
  body: "You have sent GHS 10.00 to AMA ADJEI. Trans ID: 99887766. Your Vodafone Cash balance is GHS 45.00.",
  date: Date.now() - 120_000,
};

const TELECEL_CONFIRMED: MoMoSmsMessage = {
  address: "Telecel",
  body: "0000013645405283 Confirmed. GHS2.00 sent to 0534578211 - JOSHUA ANSAH on MTN MOBILE MONEY on 2026-07-08 at 15:19:37. Your Telecel Cash balance is GHS30.92.",
  date: Date.now() - 150_000,
};

const AT_MONEY_EXPENSE: MoMoSmsMessage = {
  address: "AT Money",
  body: "You have sent GHS 18.50 to KOFI STORES. Your new balance is GHS 81.50. Transaction ID: 1234567890.",
  date: Date.now() - 100_000,
};

const MTN_PROMO: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Enjoy 50% bonus on your next MoMo recharge. Dial *170# now! Available balance promo for loyal users.",
  date: Date.now() - 45_000,
};

const BALANCE_ONLY: MoMoSmsMessage = {
  address: "MTN MoMo",
  body: "Your MoMo wallet balance is GHS 50.00. Dial *170# for more services.",
  date: Date.now() - 40_000,
};

const TELECEL_PROMO: MoMoSmsMessage = {
  address: "Telecel",
  body: "Sending money from Telecel Cash to Telecel Cash remains FREE on the Telecel Play App. Download the App https://bit.ly/TelecelPlayGhana",
  date: Date.now() - 35_000,
};

const NOISE: MoMoSmsMessage = {
  address: "Friend",
  body: "See you at church tomorrow",
  date: Date.now() - 30_000,
};

const SENDER_ALIAS_CASES = [
  ["MobileMoney", MTN_EXPENSE.body],
  ["Mobile Money", MTN_EXPENSE.body],
  ["MTN", MTN_EXPENSE.body],
  ["MTN MoMo", MTN_EXPENSE.body],
  ["MTN Mobile Money", MTN_EXPENSE.body],
  ["T-Cash", TELECEL_CONFIRMED.body],
  ["TCASH", TELECEL_CONFIRMED.body],
  ["Telecel", TELECEL_CONFIRMED.body],
  ["Telecel Cash", TELECEL_CONFIRMED.body],
  ["Vodafone", TELECEL_EXPENSE.body],
  ["Vodafone Cash", TELECEL_EXPENSE.body],
  ["AT Money", AT_MONEY_EXPENSE.body],
  ["AT-Money", AT_MONEY_EXPENSE.body],
  ["AirtelTigo", AT_MONEY_EXPENSE.body],
  ["AirtelTigo Money", AT_MONEY_EXPENSE.body],
] as const;

const SPOOFED_OR_UNVERIFIED_SENDER_CASES = [
  "SCAM-MTN-ALERT",
  "FAKE-AT-Money",
  "PROMO-Telecel",
  "X-MobileMoney",
  "TelecelCashSupport",
  "ATMoneyOffers",
  "MTN-Customer-Care",
  "M0BILEMONEY",
  "M.T.N.",
  "*MTN*",
  "M_T_N",
  "MOMO",
  "MОBILEMONEY", // The second character is Cyrillic O.
  "MTN\u200b", // Zero-width space.
  "100",
  "170",
  "181",
  "155",
] as const;

describe("momoSmsFilters", () => {
  it("keeps the native auto-capture sender allowlist aligned with the inbox scan", () => {
    const nativeParser = readFileSync(
      resolve(__dirname, "../../native/momo-sms/sms/MoMoSmsParser.kt"),
      "utf8",
    );
    const aliasesBlock = nativeParser.match(/private val senderAliases = mapOf\(([\s\S]*?)\n  \)/)?.[1];
    expect(aliasesBlock).toBeDefined();
    const nativeAliases = [...(aliasesBlock ?? "").matchAll(/"([A-Z0-9 -]+)"/g)]
      .map((match) => match[1])
      .filter((alias) => !alias.includes("_"))
      .sort();
    const foregroundAliases = Object.values(MOMO_SENDER_ALIASES)
      .flatMap((aliases) => aliases.map((alias) => canonicalizeSmsSender(alias)))
      .sort();
    expect(nativeAliases).toEqual(foregroundAliases);
  });

  it.each(SENDER_ALIAS_CASES)("accepts exact sender alias %s with its provider body", (address, body) => {
    expect(isLikelyMoMoSms({ address, body })).toBe(true);
    expect(isScanEligibleSender(address)).toBe(true);
  });

  it.each(SPOOFED_OR_UNVERIFIED_SENDER_CASES)("rejects non-exact or unverified sender %s", (address) => {
    const message = { address, body: MTN_EXPENSE.body, date: Date.now() };
    expect(isLikelyMoMoSender(address)).toBe(false);
    expect(isScanEligibleSender(address)).toBe(false);
    expect(isLikelyMoMoSms(message)).toBe(false);
    expect(filterMoMoSmsMessages([message], { minDateMs: 0 })).toEqual([]);
    expect(buildMoMoImportCandidate(message)).toBeNull();
  });

  it("does not infer a trusted provider from a body when a supplied sender is unknown", () => {
    const message = {
      address: "Customer-Care-Notice",
      body: MTN_EXPENSE.body,
      date: Date.now(),
    };
    expect(isLikelyMoMoSms(message)).toBe(false);
    expect(buildMoMoImportCandidate(message)).toBeNull();
  });

  it("still infers the provider from a body when no sender is supplied for manual input", () => {
    const candidate = buildMoMoImportCandidate({ body: MTN_EXPENSE.body, date: Date.now() });
    expect(candidate?.provider).toBe("mtn_momo");
  });

  it.each(["GH₵", "GH¢", "GHC"])("normalizes Ghana cedi marker %s in a transaction body", (currency) => {
    const message = {
      address: "MobileMoney",
      body: `Payment made for ${currency} 12.50 to TEST SHOP. Transaction ID: CURRENCY-CASE`,
      date: Date.now(),
    };
    expect(isLikelyMoMoSms(message)).toBe(true);
    expect(buildMoMoImportCandidate(message)?.principalPesewas).toBe(1250);
  });

  it("accepts MTN your payment completed SMS", () => {
    expect(isLikelyMoMoSms(MTN_PAYMENT_COMPLETED)).toBe(true);
  });

  it("accepts MTN airtime your payment completed SMS", () => {
    expect(isLikelyMoMoSms(MTN_AIRTIME_PAYMENT)).toBe(true);
  });

  it("matches only explicitly supported sender separators", () => {
    expect(canonicalizeSmsSender("MobileMoney")).toBe("MOBILEMONEY");
    expect(canonicalizeSmsSender("Mobile Money")).toBe("MOBILE MONEY");
    expect(canonicalizeSmsSender("AT-Money")).toBe("AT-MONEY");
    expect(canonicalizeSmsSender("M.T.N.")).toBe("");
    expect(canonicalizeSmsSender("*MTN*")).toBe("");
    expect(isLikelyMoMoSender("MobileMoney")).toBe(true);
  });

  it("accepts MTN airtime SMS from MobileMoney sender", () => {
    expect(isLikelyMoMoSms(MTN_AIRTIME_MOBILEMONEY_SENDER)).toBe(true);
  });

  it("accepts MTN payment-for and purchased-airtime SMS", () => {
    expect(
      isLikelyMoMoSms({
        address: "MobileMoney",
        body: "Payment for GHS 40.00 to MELCOM. Transaction ID: 445566.",
      }),
    ).toBe(true);
    expect(
      isLikelyMoMoSms({
        address: "MobileMoney",
        body: "You have successfully purchased GHS 100.00 Airtime from MTN on 2026-09-03. Ref: 889900.",
      }),
    ).toBe(true);
  });

  it("accepts MTN MoMo payment SMS", () => {
    expect(isLikelyMoMoSms(MTN_EXPENSE)).toBe(true);
  });

  it("does not upload incoming transaction alerts", () => {
    expect(isLikelyMoMoSms(MTN_INCOME)).toBe(false);
  });

  it("accepts Telecel/Vodafone Cash payment SMS", () => {
    expect(isLikelyMoMoSms(TELECEL_EXPENSE)).toBe(true);
  });

  it("accepts Telecel T-Cash Confirmed transaction SMS", () => {
    expect(isLikelyMoMoSms(TELECEL_CONFIRMED)).toBe(true);
  });

  it("accepts AT Money outflow alerts", () => {
    expect(isLikelyMoMoSms(AT_MONEY_EXPENSE)).toBe(true);
  });

  it("rejects a valid-looking transaction from an untrusted sender", () => {
    expect(
      isLikelyMoMoSms({ ...MTN_EXPENSE, address: "0240000000" }),
    ).toBe(false);
  });

  it("requires the body format to match the sender's provider", () => {
    expect(
      isLikelyMoMoSms({ ...AT_MONEY_EXPENSE, address: "MTN MoMo" }),
    ).toBe(false);
  });

  it("rejects MTN promos and marketing SMS", () => {
    expect(isLikelyMoMoSms(MTN_PROMO)).toBe(false);
    expect(isMoMoTransactionBody(MTN_PROMO.body)).toBe(false);
  });

  it("rejects balance-only inquiries without a transaction", () => {
    expect(isLikelyMoMoSms(BALANCE_ONLY)).toBe(false);
  });

  it("rejects Telecel promo-only SMS without a transaction", () => {
    expect(isLikelyMoMoSms(TELECEL_PROMO)).toBe(false);
  });

  it("treats MTN, Telecel, and AT Money senders as scan-eligible even if stored flags were mixed", () => {
    expect(isScanEligibleSender("MTN MoMo")).toBe(true);
    expect(isScanEligibleSender("Telecel")).toBe(true);
    expect(isScanEligibleSender("AT Money")).toBe(true);
    expect(isScanEligibleSender("Friend")).toBe(false);
  });

  it("rejects unrelated SMS", () => {
    expect(isLikelyMoMoSms(NOISE)).toBe(false);
  });

  it("filters by date window and transaction heuristics", () => {
    const minDateMs = Date.now() - 86_400_000;
    const rows = filterMoMoSmsMessages(
      [
        MTN_EXPENSE,
        TELECEL_EXPENSE,
        TELECEL_CONFIRMED,
        AT_MONEY_EXPENSE,
        MTN_PROMO,
        BALANCE_ONLY,
        NOISE,
        { ...MTN_EXPENSE, date: minDateMs - 1 },
      ],
      { minDateMs },
    );
    expect(rows.map((row) => row.address)).toEqual([
      "MTN MoMo",
      "AT Money",
      "Telecel",
      "Telecel",
    ]);
  });

  it("audits a clean fixture inbox and returns only the expected provider outflows", () => {
    const now = Date.now();
    const cleanInbox: Array<MoMoSmsMessage & { fixtureId: string }> = [
      { ...MTN_EXPENSE, fixtureId: "mtn-outflow", date: now - 3_000 },
      { ...TELECEL_CONFIRMED, fixtureId: "telecel-outflow", date: now - 2_000 },
      { ...AT_MONEY_EXPENSE, fixtureId: "at-outflow", date: now - 1_000 },
      { ...MTN_PROMO, fixtureId: "mtn-promo", date: now - 900 },
      { ...TELECEL_PROMO, fixtureId: "telecel-promo", date: now - 800 },
      { ...MTN_INCOME, fixtureId: "incoming-credit", date: now - 700 },
      {
        address: "FAKE-AT-Money",
        body: AT_MONEY_EXPENSE.body,
        fixtureId: "lookalike-sender",
        date: now - 600,
      },
      {
        address: "MTN MoMo",
        body: "Payment made for GHS 10.005 to SHOP. Transaction ID: BAD-AMOUNT",
        fixtureId: "malformed-amount",
        date: now - 500,
      },
      {
        ...MTN_EXPENSE,
        fixtureId: "outside-scan-window",
        date: now - 86_400_001,
      },
      { ...AT_MONEY_EXPENSE, fixtureId: "future-message", date: now + 1 },
      { ...TELECEL_EXPENSE, fixtureId: "invalid-date", date: Number.NaN },
    ];

    const candidates = filterMoMoSmsMessages(cleanInbox, {
      minDateMs: now - 86_400_000,
      maxDateMs: now,
    });

    expect(candidates.map((message) => message.fixtureId)).toEqual([
      "at-outflow",
      "telecel-outflow",
      "mtn-outflow",
    ]);
    expect(candidates.map((message) => buildMoMoImportCandidate(message)?.provider)).toEqual([
      "at_money",
      "telecel_cash",
      "mtn_momo",
    ]);
    expect(candidates.every((message) => {
      const candidate = buildMoMoImportCandidate(message);
      return candidate != null && candidate.principalPesewas != null &&
        candidate.principalPesewas > 0 && !("body" in candidate);
    })).toBe(true);
  });
});

describe("resolvePastedSender", () => {
  const source = {
    sender: "Telecel Cash",
    body: "You have sent GHS 10.00 to AMA. Transaction ID: ABCD1234.",
  };

  it("keeps the sender when only whitespace changes", () => {
    expect(resolvePastedSender(source, `${source.body} `)).toBe("Telecel Cash");
    expect(resolvePastedSender(source, "  You have sent GHS 10.00\nto AMA.  Transaction ID: ABCD1234.")).toBe("Telecel Cash");
  });

  it("drops the sender once the message is replaced or edited", () => {
    expect(resolvePastedSender(source, "Payment made for GHS 5.00 to MELCOM. Transaction ID: 99999999.")).toBeUndefined();
    expect(resolvePastedSender(source, source.body.replace("10.00", "20.00"))).toBeUndefined();
  });

  it("returns nothing without a source or sender", () => {
    expect(resolvePastedSender(null, source.body)).toBeUndefined();
    expect(resolvePastedSender({ sender: "", body: source.body }, source.body)).toBeUndefined();
  });
});

describe("isMoMoTransactionBody status words", () => {
  const MTN = "MTN MoMo";
  it("ignores status words that only appear in the free-text reference", () => {
    expect(isBody("Payment made for GHS 25.00 to MELCOM. Reference: pending invoice. Transaction ID: 12345678.", MTN)).toBe(true);
    expect(isBody("Payment made for GHS 25.00 to MELCOM. Reference: failed order retry. Transaction ID: 12345678.", MTN)).toBe(true);
  });
  it("still rejects a genuinely pending or failed transaction", () => {
    expect(isBody("Your payment of GHS 25.00 to MELCOM is pending. Transaction ID: 12345678.", MTN)).toBe(false);
    expect(isBody("Payment for GHS 25.00 to MELCOM failed. Reference: invoice. Transaction ID: 12345678.", MTN)).toBe(false);
  });
});
