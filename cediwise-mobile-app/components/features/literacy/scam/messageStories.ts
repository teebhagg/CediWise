import { CALL_SIGNS } from "@/constants/scamCalls";
import { SCAM_LEVELS } from "@/constants/scamGame";

export type StoryPlace = "bank" | "gift" | "shop" | "office" | "house" | "church" | "parcel" | "coins";

export type MessageStoryContent = {
  /** Who the message claims to be. A scam can wear a bank's or wallet's badge too, so a badge proves nothing. */
  from: "bank" | "wallet" | "company" | "person";
  title: string;
  detail: string;
  /** What stands across the street. */
  place: StoryPlace;
  /** The name over the door of a shop or office. */
  sign?: string;
  /** The money, code or thing the message is about. In a scam, it is what the thief takes. */
  parcel: string;
  /** Which way the parcel goes: to you, or from you when the message asks you for it. */
  pays?: boolean;
  /** Scams only: shown on the phone when the player falls for it. */
  loss?: string;
  /** Real messages only: who steps out, when it is not the usual person for the place. */
  helper?: string;
};

// An account emptied with a stolen PIN, code or card.
const EMPTY = "GHS 0";

/** Each message told as a short story, by scenario or call sign id. Text limits are in scamGame.test.ts. */
export const MESSAGE_STORIES: Partial<Record<string, MessageStoryContent>> = {
  "l1-q1": { from: "company", place: "gift", title: "You won 5,000", detail: "Pay GHS 50 first", parcel: "GHS 50", pays: true, loss: "-50" },
  "l1-q2": { from: "wallet", place: "shop", sign: "MART", title: "Paid GHS 35", detail: "Adom Mini Mart", parcel: "GHS 35", pays: true },
  "l1-q3": { from: "person", place: "office", sign: "WALLET", title: "Tell me PIN", detail: "Or it will close", parcel: "PIN", pays: true, loss: EMPTY },
  "l1-q4": { from: "person", place: "gift", title: "Free 1,000", detail: "Fill in your PIN", parcel: "PIN", pays: true, loss: EMPTY },
  "l1-q5": { from: "person", place: "coins", title: "Susu GHS 50", detail: "Due on Friday", parcel: "GHS 50", pays: true, helper: "The susu collector" },
  "l1-q6": { from: "company", place: "office", sign: "JOBS", title: "You are hired", detail: "Pay for uniform", parcel: "GHS 150", pays: true, loss: "-150" },
  "l1-q7": { from: "bank", place: "bank", title: "Code 000000", detail: "Do not share it", parcel: "000000" },
  "l1-q8": { from: "person", place: "bank", title: "GHS 200 sent", detail: "Please send back", parcel: "GHS 200", loss: "-200" },
  "l1-q9": { from: "company", place: "office", sign: "WORK", title: "Payslip ready", detail: "In staff portal", parcel: "Payslip" },
  "l1-q10": { from: "company", place: "office", sign: "LOANS", title: "Loan approved", detail: "Send GHS 200", parcel: "GHS 200", pays: true, loss: "-200" },

  "l2-q1": { from: "bank", place: "bank", title: "GHS 500 in", detail: "From Kwame B.", parcel: "GHS 500", loss: "-500" },
  "l2-q2": { from: "wallet", place: "shop", sign: "AGENT", title: "Cash out 100", detail: "Fee GHS 1.00", parcel: "GHS 100" },
  "l2-q3": { from: "person", place: "house", title: "It's Kofi", detail: "Send GHS 300", parcel: "GHS 300", pays: true, loss: "-300" },
  "l2-q4": { from: "company", place: "office", sign: "WALLET", title: "BLOCKED 6pm", detail: "Confirm details", parcel: "Details", pays: true, loss: EMPTY },
  "l2-q5": { from: "bank", place: "bank", title: "Keep your PIN", detail: "We never ask it", parcel: "Notice" },
  "l2-q6": { from: "company", place: "coins", title: "30% monthly", detail: "Only 12 slots", parcel: "1,000", pays: true, loss: "-1,000" },
  "l2-q7": { from: "company", place: "parcel", title: "Parcel waits", detail: "Pay GHS 80 today", parcel: "GHS 80", pays: true, loss: "-80" },
  "l2-q8": { from: "person", place: "shop", sign: "KIOSK", title: "Your order", detail: "Pay when you see", parcel: "Shoes", helper: "The delivery rider" },
  "l2-q9": { from: "company", place: "office", sign: "SCHOOL", title: "Shortlisted!", detail: "GHS 120 form fee", parcel: "GHS 120", pays: true, loss: "-120" },
  "l2-q10": { from: "company", place: "office", sign: "NETWORK", title: "5GB ends", detail: "Tonight 11:59pm", parcel: "5GB" },

  "l3-q1": { from: "company", place: "office", sign: "NETWORK", title: "Read the code", detail: "To stay safe", parcel: "Code", pays: true, loss: EMPTY },
  "l3-q2": { from: "wallet", place: "office", sign: "WALLET", title: "Request in", detail: "Reversal GHS 60", parcel: "GHS 60" },
  "l3-q3": { from: "person", place: "office", sign: "WORK", title: "Buy airtime", detail: "Send the codes", parcel: "GHS 400", pays: true, loss: "-400" },
  "l3-q4": { from: "person", place: "shop", sign: "AGENT", title: "Enter PIN", detail: "To cancel it", parcel: "PIN", pays: true, loss: EMPTY },
  "l3-q5": { from: "bank", place: "bank", title: "Statement", detail: "Open your app", parcel: "November" },
  "l3-q6": { from: "company", place: "shop", sign: "PHONES", title: "New phone", detail: "Only GHS 900", parcel: "GHS 450", pays: true, loss: "-450" },
  "l3-q7": { from: "company", place: "office", sign: "NETWORK", title: "SIM upgrade", detail: "Dial my digits", parcel: "Digits", pays: true, loss: EMPTY },
  "l3-q8": { from: "person", place: "house", title: "Rent GHS 700", detail: "Due on the 5th", parcel: "GHS 700", pays: true, helper: "The landlord" },
  "l3-q9": { from: "person", place: "shop", sign: "BAGS", title: "Sent GHS 450", detail: "Refund GHS 300", parcel: "GHS 300", pays: true, loss: "-300" },
  "l3-q10": { from: "person", place: "church", title: "Harvest", detail: "Give at church", parcel: "Pledge", pays: true, helper: "The church secretary" },

  "l4-q1": { from: "person", place: "house", title: "Phone spoilt", detail: "Send GHS 250", parcel: "GHS 250", pays: true, loss: "-250" },
  "l4-q2": { from: "bank", place: "bank", title: "Card blocked", detail: "GHS 320 stopped", parcel: "GHS 320" },
  "l4-q3": { from: "bank", place: "bank", title: "New sign-in", detail: "Secure it here", parcel: "Password", pays: true, loss: EMPTY },
  "l4-q4": { from: "company", place: "office", sign: "TAX", title: "Refund 612.35", detail: "Send card number", parcel: "Card no.", pays: true, loss: EMPTY },
  "l4-q5": { from: "company", place: "office", sign: "SCHOOL", title: "Term two fees", detail: "Due 12 January", parcel: "Fees", pays: true },
  "l4-q6": { from: "company", place: "shop", sign: "FOOD", title: "Scan to pay", detail: "New name shown", parcel: "Payment", pays: true, loss: "Gone" },
  "l4-q7": { from: "company", place: "office", sign: "POWER", title: "Owe GHS 186", detail: "Pay in 2 hours", parcel: "GHS 186", pays: true, loss: "-186" },
  "l4-q8": { from: "company", place: "office", sign: "EMAIL", title: "New password", detail: "Changed today", parcel: "Notice" },
  "l4-q9": { from: "company", place: "coins", title: "Earned GHS 45", detail: "Deposit GHS 200", parcel: "GHS 200", pays: true, loss: "-200" },
  "l4-q10": { from: "company", place: "office", sign: "LOANS", title: "Pay GHS 410", detail: "Due 28 December", parcel: "GHS 410", pays: true },

  "l5-q1": { from: "wallet", place: "office", sign: "WALLET", title: "Odd login", detail: "Reply with code", parcel: "Code", pays: true, loss: EMPTY },
  "l5-q2": { from: "bank", place: "bank", title: "1,200 spent", detail: "Card ends 4021", parcel: "Notice" },
  "l5-q3": { from: "company", place: "office", sign: "SUPPLIER", title: "New account", detail: "Pay invoice 118", parcel: "Invoice", pays: true, loss: "Gone" },
  "l5-q4": { from: "company", place: "office", sign: "SUPPORT", title: "Share screen", detail: "Open your wallet", parcel: "Screen", pays: true, loss: EMPTY },
  "l5-q5": { from: "wallet", place: "office", sign: "WALLET", title: "Code 000000", detail: "Add this phone", parcel: "000000" },
  "l5-q6": { from: "company", place: "office", sign: "RECOVERY", title: "Money back", detail: "Pay 10% first", parcel: "10% fee", pays: true, loss: "-10%" },
  "l5-q7": { from: "person", place: "office", sign: "POLICE", title: "It's me, help", detail: "Send GHS 800", parcel: "GHS 800", pays: true, loss: "-800" },
  "l5-q8": { from: "company", place: "shop", sign: "ONLINE", title: "Refund GHS 89", detail: "Order 7781", parcel: "GHS 89" },
  "l5-q9": { from: "company", place: "coins", title: "12% weekly", detail: "From GHS 2,000", parcel: "2,000", pays: true, loss: "-2,000" },
  "l5-q10": { from: "company", place: "office", sign: "NETWORK", title: "New SIM", detail: "Visit with ID", parcel: "Notice" },

  // The Call. Nothing is answered there, so these only ever show the thief running off.
  code: { from: "person", place: "office", sign: "WALLET", title: "Read the code", detail: "To secure it", parcel: "Code", pays: true },
  prompt: { from: "person", place: "shop", sign: "AGENT", title: "Enter PIN", detail: "To cancel it", parcel: "PIN", pays: true },
  dial: { from: "person", place: "office", sign: "NETWORK", title: "Dial a code", detail: "Refresh your line", parcel: "Calls", pays: true },
  family: { from: "person", place: "house", title: "It's me, help", detail: "Tell nobody", parcel: "Money", pays: true },
  staff: { from: "person", place: "office", sign: "MOMO", title: "I am staff", detail: "On my work line", parcel: "Trust", pays: true },
  knows: { from: "person", place: "shop", sign: "SHOES", title: "Hello, Ama", detail: "I know your shop", parcel: "Trust", pays: true },
  stay: { from: "person", place: "office", sign: "WALLET", title: "Don't hang up", detail: "Or it will close", parcel: "Time", pays: true },
  fear: { from: "person", place: "office", sign: "POLICE", title: "Pay now", detail: "Or officer comes", parcel: "Money", pays: true },
  listing: { from: "person", place: "shop", sign: "FOOD", title: "Approve it", detail: "To confirm order", parcel: "PIN", pays: true },
  sim: { from: "person", place: "office", sign: "NETWORK", title: "No network", detail: "Only your phone", parcel: "SIM", pays: true },
};

const DRAWN_FOR = new Map([
  ...SCAM_LEVELS.flatMap((level) => level.scenarios.map((item) => [item.id, item.message] as const)),
  ...CALL_SIGNS.map((item) => [item.id, item.heard] as const),
]);

/** The server can reword a message. Its story then no longer fits, so the plain message shows instead. */
export function storyFor(id: string, text: string) {
  return DRAWN_FOR.get(id) === text ? MESSAGE_STORIES[id] : undefined;
}
