import {
  buildMoMoImportCandidate,
} from "../momoImportCandidate";
import {
  filterMoMoSmsMessages,
  isLikelyMoMoSms,
  isScanEligibleSender,
  type MoMoSmsMessage,
} from "../momoSmsFilters";
import { previewSmsExpense } from "../momoSmsExpensePreview";

const NOW = Date.UTC(2026, 10, 17, 10, 0, 0);

function mtnBody(amount = "12.50", suffix = "CASE-0001") {
  return `Payment made for GHS ${amount} to TEST SHOP. Transaction ID: ${suffix}`;
}

const eligibilityCases = [
  { name: "MTN short sender", sender: "MTN", body: mtnBody(), expected: true },
  { name: "MTN MoMo sender", sender: "MTN MoMo", body: "Payment for GHS 3.25 to SHOP. Ref: CASE-0002", expected: true },
  { name: "MTN MobileMoney sender", sender: "MobileMoney", body: "You have successfully purchased GHS 4.00 Airtime from MTN on 2026-11-17. Ref: CASE-0003", expected: true },
  { name: "spaced Mobile Money sender", sender: "Mobile Money", body: "You have paid GHS 5.00 to TEST SHOP. Transaction ID: CASE-0004", expected: true },
  { name: "MTN completed payment wording", sender: "MTN", body: "Your payment of GHS 6.00 to TEST SHOP has been completed. Transaction ID: CASE-0005", expected: true },
  { name: "MTN cash out wording", sender: "MTN MoMo", body: "Cash Out of GHS 7.00 from TEST AGENT. Transaction ID: CASE-0006", expected: true },
  { name: "Telecel send wording", sender: "Telecel Cash", body: "You have sent GHS 8.00 to 0240000000. Transaction ID: CASE-0007", expected: true },
  { name: "T-Cash confirmed wording", sender: "T-Cash", body: "0000013645405283 Confirmed. GHS2.00 sent to 0534000000 - AMA on MTN.", expected: true },
  { name: "Vodafone Cash wording", sender: "Vodafone Cash", body: "Vodafone Cash transaction GHS 9.00 paid to TEST SHOP. Transaction ID: CASE-0009", expected: true },
  { name: "AT Money sender", sender: "AT Money", body: "You have sent GHS 10.00 to TEST SHOP. Transaction ID: CASE-0010", expected: true },
  { name: "AirtelTigo sender", sender: "AirtelTigo", body: "Payment made for GHS 11.00 to TEST SHOP. Transaction ID: CASE-0011", expected: true },
  { name: "hyphenated AT-Money sender", sender: "AT-Money", body: "You have sent GHS 12.00 to TEST SHOP. Transaction ID: CASE-0012", expected: true },
  { name: "substring spoof with MTN", sender: "SCAM-MTN-ALERT", body: mtnBody("13.00", "CASE-0013"), expected: false },
  { name: "substring spoof with AT Money", sender: "FAKE-AT-Money", body: "You have sent GHS 14.00 to TEST SHOP. Transaction ID: CASE-0014", expected: false },
  { name: "substring spoof with Telecel", sender: "PROMO-Telecel", body: "You have sent GHS 15.00 to TEST SHOP. Transaction ID: CASE-0015", expected: false },
  { name: "ordinary sender with valid-looking body", sender: "0240000000", body: mtnBody("16.00", "CASE-0016"), expected: false },
  { name: "OTP from MTN", sender: "MTN", body: "Your OTP for GHS 2.00 is 445566. Do not share it with anyone.", expected: false },
  { name: "incoming MTN payment", sender: "MTN", body: "Payment received for GHS 20.00 from TEST PERSON. Transaction ID: CASE-0018", expected: false },
  { name: "MTN balance notice", sender: "MTN", body: "Your current balance is GHS 20.00. Visit our app for offers.", expected: false },
  { name: "failed MTN payment", sender: "MTN", body: "Payment made for GHS 21.00 to TEST SHOP failed. Transaction ID: CASE-0020", expected: false },
];

describe("SMS adversarial cases 1-20: sender and transaction filtering", () => {
  it.each(eligibilityCases)("$name", ({ sender, body, expected }) => {
    expect(isLikelyMoMoSms({ address: sender, body })).toBe(expected);
  });
});

const amountCases: Array<{
  name: string;
  amount: string;
  expected: number | null;
}> = [
  { name: "one pesewa", amount: "0.01", expected: 0.01 },
  { name: "ten pesewas", amount: "0.10", expected: 0.1 },
  { name: "whole cedi", amount: "1", expected: 1 },
  { name: "one decimal place", amount: "1.5", expected: 1.5 },
  { name: "two decimal places", amount: "1.50", expected: 1.5 },
  { name: "largest cents below one thousand", amount: "999.99", expected: 999.99 },
  { name: "thousands separator", amount: "1,000.00", expected: 1000 },
  { name: "thousands separator with cents", amount: "10,000.01", expected: 10000.01 },
  { name: "six-digit amount", amount: "999,999.99", expected: 999999.99 },
  { name: "seven-digit amount", amount: "1,000,000.00", expected: 1000000 },
  { name: "leading zeroes", amount: "0002.00", expected: 2 },
  { name: "large but safe amount", amount: "90,000,000,000.00", expected: 90000000000 },
  { name: "zero amount", amount: "0.00", expected: null },
  { name: "malformed comma grouping", amount: "1,00.00", expected: null },
  { name: "repeated comma separator", amount: "1,,000.00", expected: null },
  { name: "three decimal places", amount: "10.005", expected: null },
  { name: "trailing decimal point", amount: "10.", expected: null },
  { name: "negative amount", amount: "-10.00", expected: null },
  { name: "decimal without leading digit", amount: ".99", expected: null },
  { name: "amount over safe pesewas range", amount: "90,071,992,547,409.92", expected: null },
];

describe("SMS adversarial cases 21-40: amount and currency parsing", () => {
  for (const testCase of amountCases) {
    it(testCase.name, () => {
      const message: MoMoSmsMessage = {
        address: "MTN MoMo",
        body: mtnBody(testCase.amount, "AMOUNT-CASE"),
        date: NOW,
      };
      const preview = previewSmsExpense(message);
      if (testCase.expected === null) {
        expect(preview).toBeNull();
      } else {
        expect(preview?.amount).toBe(testCase.expected);
      }
      if (testCase.name === "three decimal places") {
        expect(buildMoMoImportCandidate(message)).toBeNull();
      }
    });
  }
});

const candidateAndWindowCases = [
  {
    name: "builds high-confidence merchant expense",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: mtnBody(), date: NOW })).toMatchObject({ eventType: "merchant_payment", principalPesewas: 1250, confidence: "high", classification: "expense" }),
  },
  {
    name: "infers MTN from a pasted payment body",
    run: () => expect(buildMoMoImportCandidate({ body: mtnBody(), date: NOW })?.provider).toBe("mtn_momo"),
  },
  {
    name: "keeps Telecel P2P unclassified for review",
    run: () => expect(buildMoMoImportCandidate({ address: "T-Cash", body: "0000013645405283 Confirmed. GHS2.00 sent to 0534000000 - AMA on MTN.", date: NOW })).toMatchObject({ eventType: "p2p_send", classification: null, receiptId: "0000013645405283" }),
  },
  {
    name: "classifies AT data bundle as expense",
    run: () => expect(buildMoMoImportCandidate({ address: "AT-Money", body: "You have sent GHS 12.50 to 0247777777 for data bundle. Transaction ID: AT-CASE-0044", date: NOW })).toMatchObject({ eventType: "airtime_data", classification: "expense", principalPesewas: 1250 }),
  },
  {
    name: "keeps plain AT P2P unclassified",
    run: () => expect(buildMoMoImportCandidate({ address: "AT-Money", body: "You have sent GHS 20.00 to 0247777777. Transaction ID: AT-CASE-0045", date: NOW })).toMatchObject({ eventType: "p2p_send", classification: null }),
  },
  {
    name: "does not classify cash out as expense",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: "Cash Out of GHS 7.00 from TEST AGENT. Transaction ID: CASE-0046", date: NOW })).toMatchObject({ eventType: "cash_out", classification: null }),
  },
  {
    name: "does not classify incoming credit as expense",
    run: () => expect(buildMoMoImportCandidate({ address: "Telecel", body: "You have received GHS 8.00 from AMA. Transaction ID: CASE-0047", date: NOW })).toBeNull(),
  },
  {
    name: "links reversal to its original receipt",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: "Reversal of original transaction ID: CASE-0048", date: NOW })).toMatchObject({ eventType: "reversal", reversedReceiptId: "CASE-0048", confidence: "high" }),
  },
  {
    name: "rejects zero-value candidate",
    run: () => {
      const message = { address: "MTN", body: mtnBody("0.00", "CASE-0049"), date: NOW };
      expect(isLikelyMoMoSms(message)).toBe(false);
      expect(buildMoMoImportCandidate(message)).toBeNull();
      expect(previewSmsExpense(message)).toBeNull();
    },
  },
  {
    name: "rejects malformed three-decimal candidate",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: mtnBody("10.005", "CASE-0050"), date: NOW })).toBeNull(),
  },
  {
    name: "rejects non-finite timestamp candidate",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: mtnBody(), date: Number.NaN })).toBeNull(),
  },
  {
    name: "rejects zero timestamp candidate",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: mtnBody(), date: 0 })).toBeNull(),
  },
  {
    name: "keeps candidate identity stable on exact retry",
    run: () => {
      const message = { address: "MTN", body: mtnBody(), date: NOW };
      expect(buildMoMoImportCandidate(message)?.clientImportId).toBe(buildMoMoImportCandidate(message)?.clientImportId);
    },
  },
  {
    name: "normalizes whitespace before candidate identity",
    run: () => {
      const first = { address: "MTN", body: mtnBody(), date: NOW };
      const second = { address: "MTN", body: mtnBody().replaceAll(" ", "  "), date: NOW };
      expect(buildMoMoImportCandidate(first)?.clientImportId).toBe(buildMoMoImportCandidate(second)?.clientImportId);
    },
  },
  {
    name: "candidate changes when received timestamp changes",
    run: () => {
      const body = mtnBody();
      expect(buildMoMoImportCandidate({ address: "MTN", body, date: NOW })?.clientImportId).not.toBe(buildMoMoImportCandidate({ address: "MTN", body, date: NOW + 1 })?.clientImportId);
    },
  },
  {
    name: "candidate contains no raw message body field",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: mtnBody(), date: NOW })).not.toHaveProperty("body"),
  },
  {
    name: "extracts fee in pesewas",
    run: () => expect(buildMoMoImportCandidate({ address: "MTN", body: `${mtnBody()} Fee: GHS 0.50`, date: NOW })?.feePesewas).toBe(50),
  },
  {
    name: "leaves identical inbox rows visible for server dedupe",
    run: () => {
      const message = { address: "MTN", body: mtnBody(), date: NOW };
      expect(filterMoMoSmsMessages([message, message], { minDateMs: NOW - 1, maxDateMs: NOW })).toHaveLength(2);
    },
  },
  {
    name: "includes a message exactly on the lower scan boundary",
    run: () => {
      const message = { address: "MTN", body: mtnBody(), date: NOW };
      expect(filterMoMoSmsMessages([message], { minDateMs: NOW, maxDateMs: NOW })).toHaveLength(1);
    },
  },
  {
    name: "excludes a NaN timestamp from the scan window",
    run: () => {
      const message = { address: "MTN", body: mtnBody(), date: Number.NaN };
      expect(filterMoMoSmsMessages([message], { minDateMs: NOW - 1, maxDateMs: NOW })).toHaveLength(0);
    },
  },
];

describe("SMS adversarial cases 41-60: candidate, retry, and time-window behavior", () => {
  for (const testCase of candidateAndWindowCases) {
    it(testCase.name, testCase.run);
  }
});

const normalizedSenderCases = [
  { name: "lowercase MTN", sender: "mtn", body: mtnBody() },
  { name: "spaced MTN MoMo", sender: "mtn momo", body: mtnBody() },
  { name: "hyphenated MTN Mobile Money", sender: "mtn-mobile-money", body: mtnBody() },
  { name: "lowercase MobileMoney", sender: "mobilemoney", body: mtnBody() },
  { name: "lowercase Telecel Cash", sender: "telecel cash", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0065" },
  { name: "spaced T-Cash", sender: "t cash", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0066" },
  { name: "hyphenated Vodafone Cash", sender: "vodafone-cash", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0067" },
  { name: "hyphenated AT Money", sender: "at-money", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0068" },
  { name: "hyphenated AirtelTigo Money", sender: "airtel-tigo-money", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0069" },
  { name: "ordinary surrounding spaces", sender: "  AT Money  ", body: "You have sent GHS 8.00 to TEST PERSON. Ref: CASE-0070" },
] as const;

describe("SMS adversarial cases 61-70: canonical sender variants", () => {
  it.each(normalizedSenderCases)("accepts $name", ({ sender, body }) => {
    expect(isLikelyMoMoSms({ address: sender, body })).toBe(true);
  });
});

const unsafeSenderCases = [
  { name: "leading newline", sender: "\nMTN" },
  { name: "trailing tab", sender: "MTN\t" },
  { name: "zero-width space", sender: "MTN\u200b" },
  { name: "Cyrillic homoglyph", sender: "MТN" },
  { name: "nonbreaking space", sender: "MTN\u00a0" },
  { name: "fullwidth characters", sender: "ＭＴＮ" },
  { name: "byte order mark", sender: "MTN\ufeff" },
  { name: "right-to-left override", sender: "MTN\u202e" },
  { name: "decorative punctuation wrapper", sender: "*MTN*" },
  { name: "unlisted period separator", sender: "MTN.MOMO" },
] as const;

describe("SMS adversarial cases 71-80: sender control and Unicode spoofing", () => {
  it.each(unsafeSenderCases)("rejects $name", ({ sender }) => {
    expect(isLikelyMoMoSms({ address: sender, body: mtnBody() })).toBe(false);
    expect(isScanEligibleSender(sender)).toBe(false);
  });
});

const strictAmountCases = [
  { name: "accepts valid grouped large amount", amount: "12,345,678.90", expected: true },
  { name: "accepts ungrouped thousands", amount: "12345.67", expected: true },
  { name: "rejects invalid first comma group", amount: "12,34.56", expected: false },
  { name: "rejects invalid multi-group sequence", amount: "1,0000.00", expected: false },
  { name: "rejects a plus sign", amount: "+10.00", expected: false },
  { name: "rejects a leading decimal point", amount: ".50", expected: false },
  { name: "rejects an underscore separator", amount: "1_000.00", expected: false },
  { name: "rejects a currency suffix attached to the number", amount: "10.00USD", expected: false },
  { name: "rejects a trailing decimal point", amount: "10.", expected: false },
  { name: "rejects a negative principal", amount: "-10.00", expected: false },
] as const;

describe("SMS adversarial cases 81-90: strict currency amount parsing", () => {
  it.each(strictAmountCases)("$name", ({ amount, expected }) => {
    const message = { address: "MTN", body: mtnBody(amount, "STRICT-AMOUNT"), date: NOW };
    expect(isLikelyMoMoSms(message)).toBe(expected);
    expect(buildMoMoImportCandidate(message) != null).toBe(expected);
    expect(previewSmsExpense(message) != null).toBe(expected);
  });
});

const dateWindowCases = [
  { name: "includes exact lower bound", dates: [NOW], min: NOW, max: NOW, expected: 1 },
  { name: "includes exact upper bound", dates: [NOW], min: NOW, max: NOW, expected: 1 },
  { name: "excludes one millisecond before lower bound", dates: [NOW - 1], min: NOW, max: NOW + 10, expected: 0 },
  { name: "excludes one millisecond after upper bound", dates: [NOW + 1], min: NOW - 10, max: NOW, expected: 0 },
  { name: "excludes NaN timestamp", dates: [Number.NaN], min: NOW - 10, max: NOW + 10, expected: 0 },
  { name: "excludes positive infinity", dates: [Number.POSITIVE_INFINITY], min: NOW - 10, max: NOW + 10, expected: 0 },
  { name: "excludes negative infinity", dates: [Number.NEGATIVE_INFINITY], min: NOW - 10, max: NOW + 10, expected: 0 },
  { name: "excludes zero timestamp", dates: [0], min: 0, max: NOW + 10, expected: 0 },
  { name: "sorts newest first", dates: [NOW - 3, NOW - 1, NOW - 2], min: NOW - 10, max: NOW, expected: 3, sorted: [NOW - 1, NOW - 2, NOW - 3] },
  { name: "handles empty inbox", dates: [], min: NOW - 10, max: NOW, expected: 0 },
] as const;

describe("SMS adversarial cases 91-100: scan window boundaries and invalid dates", () => {
  it.each(dateWindowCases)("$name", ({ dates, min, max, expected, ...extra }) => {
    const messages: MoMoSmsMessage[] = dates.map((date) => ({ address: "MTN", body: mtnBody(), date }));
    const filtered = filterMoMoSmsMessages(messages, { minDateMs: min, maxDateMs: max });
    expect(filtered).toHaveLength(expected);
    if ("sorted" in extra && extra.sorted) expect(filtered.map((message) => message.date)).toEqual(extra.sorted);
  });
});
