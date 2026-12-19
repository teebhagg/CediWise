/**
 * "Real or Scam?" practice game: five levels of ten scenarios, harder from 1 to 10 and from
 * level to level. Every sender, number and link is made up. "genuine" scenarios assume the
 * reader did the thing the message describes, and the message says so in `context`.
 */
export type ScamVerdict = "scam" | "genuine";
export type ScamChannel = "sms" | "call" | "chat" | "email" | "social";

export type ScamScenario = {
  id: string;
  /** Short name, shown on results and in the admin analytics. */
  label: string;
  channel: ScamChannel;
  sender: string;
  /** What the reader knows when the message arrives. */
  context?: string;
  message: string;
  verdict: ScamVerdict;
  clue: string;
};

export type ScamLevelId = 1 | 2 | 3 | 4 | 5;

export type ScamLevel = {
  id: ScamLevelId;
  name: string;
  tagline: string;
  scenarios: ScamScenario[];
};

/** Bump when scenarios change, so analytics never mixes different wordings. */
export const SCAM_CONTENT_VERSION = "2026-12-19";
export const SCAM_PASS_SCORE = 7;

type Row = [
  label: string,
  channel: ScamChannel,
  sender: string,
  verdict: ScamVerdict,
  message: string,
  clue: string,
  context?: string,
];

const scenarios = (level: number, rows: Row[]): ScamScenario[] =>
  rows.map(([label, channel, sender, verdict, message, clue, context], index) => ({
    id: `l${level}-q${index + 1}`,
    label,
    channel,
    sender,
    verdict,
    message,
    clue,
    context,
  }));

const BEGINNER = scenarios(1, [
  ["Prize fee", "sms", "PromoDesk", "scam", "CONGRATULATIONS!!! You won GHS 5,000. Send GHS 50 processing fee to claim today.", "Real prizes never ask you to pay first."],
  ["Your own purchase", "sms", "Your wallet", "genuine", "You paid GHS 35.00 to Adom Mini Mart. Balance GHS 180.50.", "It records something you did and asks for nothing.", "You just paid at the shop."],
  ["PIN over the phone", "call", "Unknown caller", "scam", "“Madam, give me your wallet PIN so I can stop your account from closing.”", "Nobody genuine ever needs your PIN. Hang up."],
  ["Free money link", "chat", "Forwarded many times", "scam", "Government is giving everyone GHS 1,000! Tap free-cash-gh.example and fill your PIN.", "Free money plus a link plus your PIN is always fraud."],
  ["Susu reminder", "chat", "Susu group", "genuine", "Reminder: this week's GHS 50 contribution is due Friday, as we agreed. Bring your card.", "It matches an agreement you made and asks for nothing secret.", "You joined this susu group last month."],
  ["Pay to get hired", "sms", "HR Recruiter", "scam", "You are hired! Pay GHS 150 for your uniform before Monday or lose the job.", "A job that asks you to pay first is a trap."],
  ["Code warning", "sms", "Your bank", "genuine", "Your one-time code is 000000. Do not share it with anyone, including bank staff.", "A code you asked for, with a warning not to share it, is normal.", "You are signing in to your bank app right now."],
  ["Mistaken transfer", "sms", "055 000 2222", "scam", "Sorry, I sent GHS 200 to you by mistake. Please send it back, my child is sick.", "Check your own balance. Let your provider handle any reversal."],
  ["Payslips ready", "email", "Staff portal notice", "genuine", "This month's payslips are ready in the usual staff portal. Nothing to pay, nothing to send.", "No link, no fee and no secret. Open the portal the way you always do.", "Your employer sends this every month."],
  ["Loan insurance", "sms", "QuickLoan Agent", "scam", "Your GHS 10,000 loan is approved. Send GHS 200 insurance to release it.", "A fee to release a loan is a common trick."],
]);

const CATCH_ON = scenarios(2, [
  ["Alert from a phone number", "sms", "024 000 1111", "scam", "You have received GHS 500.00 from KWAME B. Your new balance is GHS 512.40.", "Payment alerts do not come from ordinary numbers. Check your balance in your own menu."],
  ["Cash-out record", "sms", "Your wallet", "genuine", "Cash out of GHS 100.00 completed. Fee GHS 1.00. Balance GHS 240.00.", "It matches what you just did and asks for nothing.", "You took cash from the agent a minute ago."],
  ["New number, urgent", "chat", "Unknown number", "scam", "Auntie, it's Kofi, this is my new number. Send GHS 300 quickly, I'll explain later.", "Call the person on the number you already have before sending anything."],
  ["Blocked tonight", "sms", "ALERT", "scam", "Your wallet will be BLOCKED at 6pm. Confirm your details at wallet-verify.example now.", "A deadline and a link to 'verify' are built to rush you."],
  ["Bank safety note", "sms", "Your bank", "genuine", "We will never ask for your PIN. For help, visit a branch or call the number on your card.", "It asks for nothing and sends you to channels you already trust."],
  ["Monthly 30 percent", "social", "InvestPro Ghana", "scam", "Put in GHS 1,000, take 30% every month, guaranteed. Only 12 slots left.", "Guaranteed high returns and a rush to join are classic signs."],
  ["Parcel clearance", "sms", "Parcel Office", "scam", "A parcel from abroad is waiting. Pay GHS 80 clearance to 055 000 7777 today.", "You expected no parcel, and couriers do not take fees to a personal number."],
  ["Delivery you ordered", "call", "Delivery rider", "genuine", "“Good afternoon, I have your order from the shop. I'm at the blue kiosk; you pay the balance when you see it.”", "You placed the order, and you pay only once you see the goods.", "You ordered shoes yesterday with payment on delivery."],
  ["Scholarship form fee", "email", "Scholarship Board", "scam", "You are shortlisted! Pay a GHS 120 form fee within 24 hours to secure your place.", "Shortlisting you for something you never applied for, then charging, is a scam."],
  ["Bundle expiry", "sms", "Your network", "genuine", "Your 5GB data bundle expires tonight at 11:59pm. Buy again from your usual short code.", "No link and no secret. You act through the menu you already know.", "You bought the bundle a week ago."],
]);

const AWARE = scenarios(3, [
  ["Read me the code", "call", "Network support", "scam", "“Good afternoon. To protect your wallet from fraud, kindly read me the code we just sent you.”", "Polite callers can still be thieves. The code is the key to your wallet."],
  ["Reversal you asked for", "sms", "Your wallet", "genuine", "Your reversal request for GHS 60.00 has been received. We will text you the outcome.", "It answers a request you made and asks for nothing more.", "You called your provider about a wrong transfer this morning."],
  ["Boss needs airtime", "chat", "Your manager (new number)", "scam", "I'm in a meeting and can't talk. Buy GHS 400 airtime for a client and send me the codes. I'll refund you.", "Secrecy, urgency and unusual purchases point to someone posing as your boss."],
  ["Approve this prompt", "call", "Agent desk", "scam", "“A payment prompt is coming to your phone. Enter your PIN to cancel the wrong transaction.”", "Entering your PIN on a prompt approves a payment. It never cancels one."],
  ["Statement in the app", "email", "Your bank", "genuine", "Your November statement is ready. Open your banking app as you normally would to view it. We have attached nothing.", "No link, no attachment, no request.", "You get one at the start of each month."],
  ["Too-cheap phone", "social", "Accra Phone Deals", "scam", "Brand new flagship phone GHS 900. Pay half by MoMo to reserve; many buyers waiting.", "A price far below market plus a deposit before seeing it is a warning."],
  ["SIM upgrade", "call", "SIM upgrade team", "scam", "“We are upgrading your SIM. Dial the digits I give you, then tell me what appears.”", "Those digits can forward your calls or swap your SIM to them."],
  ["Rent from your landlord", "chat", "Landlord", "genuine", "Good morning. Rent of GHS 700 is due on the 5th as usual. Same account as last time; call me if anything is unclear.", "Expected, unchanged details, and an invitation to call.", "You have rented from them for two years."],
  ["Overpayment from buyer", "sms", "054 000 3333", "scam", "I've sent GHS 450 for the GHS 150 bag. Please refund the GHS 300 extra quickly.", "Overpayment then a refund request is a classic. Check your balance first."],
  ["Church harvest", "chat", "Church secretary", "genuine", "Harvest is this Sunday. Pledges can be given at the church office or in the envelope. No phone payments, please.", "It steers you away from sending money by phone."],
]);

const DETECT = scenarios(4, [
  ["Friend's voice note", "chat", "Ama (your friend)", "scam", "Hey, my phone is spoilt and this is urgent. Please send GHS 250 to 059 000 4444, not my usual number.", "A known name with a new payment number means the account may be taken over. Call them."],
  ["Fraud team callback", "sms", "Your bank", "genuine", "We blocked a card payment of GHS 320 we found unusual. If it was not you, call the number printed on your card.", "It asks you to use the number you already hold, not one in the message.", "Your card is in your wallet."],
  ["Look-alike web address", "email", "security@yourbank-help.example", "scam", "We noticed a new sign-in. Secure your account here: yourbank-help.example/secure", "The address only looks like your bank. Type your bank's address yourself."],
  ["Tax refund", "sms", "Revenue Refunds", "scam", "You are due a GHS 612.35 tax refund. Submit your card number and expiry to receive it by Friday.", "An exact figure feels real, but a refund never needs your card details."],
  ["School fees notice", "sms", "School bursar", "genuine", "Term two fees are due 12 January. Pay at the school's bank branch with your ward's ID, as printed on the bill.", "It matches the printed bill and uses the same way to pay.", "The bill came home with your child."],
  ["QR on the counter", "social", "Sticker at a food stall", "scam", "Scan to pay. A new sticker is pasted over the old one and the name shown is a person you don't know.", "Check the name before you confirm. Stickers can be swapped."],
  ["Utility disconnection", "sms", "Power Support", "scam", "Meter 0042: arrears GHS 186. Pay to 050 000 9090 within 2 hours to avoid disconnection.", "Utilities do not collect on a personal number against a two-hour clock."],
  ["Password changed", "email", "Your email provider", "genuine", "Your password was changed today. If you did this, no action is needed. If not, open your account settings yourself.", "No pressure to click. You check in your own settings.", "You changed your password an hour ago."],
  ["Job with a task deposit", "chat", "Online Tasks HR", "scam", "Great work, you earned GHS 45! Unlock the next set by depositing GHS 200; you'll get back GHS 320.", "Small early payouts build trust before a bigger deposit disappears."],
  ["Loan repayment date", "sms", "Your savings and loans", "genuine", "Your instalment of GHS 410 is due 28 December. Pay at any branch or by your standing order.", "Correct amount you expect, usual ways to pay, nothing secret.", "You took this loan and know the amount."],
]);

const STAY_WOKE = scenarios(5, [
  ["Thread hijack", "sms", "Your wallet", "scam", "Your wallet: Suspicious login. Reply with the code we sent to cancel it.", "It can sit in the same thread as real alerts. No provider asks you to reply with a code."],
  ["Urgent but real", "sms", "Your bank", "genuine", "URGENT: your card ending 4021 was used for GHS 1,200. If this wasn't you, call the number on your card now.", "Urgent is not the same as fake. It asks for no details and points to your card.", "Your card does end in 4021."],
  ["Changed supplier account", "email", "accounts@supplier-co.example", "scam", "Please note our bank details have changed. Kindly settle invoice 118 into the new account today. Regards, Efua", "Changed payment details are the biggest business fraud. Confirm by phone on a number you already have."],
  ["Screen share help", "call", "App support", "scam", "“I'll help you fix the failed transfer. Install this screen-sharing app and open your wallet so I can see.”", "Screen sharing lets them watch your PIN and codes."],
  ["Code you requested", "sms", "Your wallet", "genuine", "Use 000000 to confirm adding this phone to your wallet. If you did not ask for this, ignore it and call us.", "You started this action, and it asks you to type the code yourself, not to tell anyone.", "You are setting up your new phone."],
  ["Recovery agent", "social", "FundsRecovery Experts", "scam", "We saw you lost money to fraud. Pay a 10% fee and we will recover everything within 72 hours.", "People who lose money are targeted a second time."],
  ["Deepfake relative", "call", "Sounds like your brother", "scam", "“It's me, I'm at the police station. Don't tell Mum. Send GHS 800 to the officer's number now.”", "Voices can be copied. Hang up and call your brother on his own number."],
  ["Refund to your card", "email", "Online shop you use", "genuine", "Your refund of GHS 89 for order 7781 has been sent to the card you paid with. It may take 5 working days.", "Nothing to click or pay, and the money goes back the way it came.", "You returned order 7781."],
  ["Investment with a licence", "social", "Verified-looking page", "scam", "Licensed and approved. Screenshots from 400 members. Minimum GHS 2,000, 12% weekly. Licence no. on request.", "Screenshots and claims are easy to fake. Check the regulator's own list, and doubt 12% a week."],
  ["SIM went silent", "email", "Your network", "genuine", "A SIM replacement was requested for your number. If this was not you, visit a service centre with your ID today.", "A real warning sends you in person with ID. Go at once: this could be a SIM swap.", "You did not ask for a new SIM."],
]);

export const SCAM_LEVELS: ScamLevel[] = [
  { id: 1, name: "Beginner", tagline: "Spot the obvious tricks", scenarios: BEGINNER },
  { id: 2, name: "Catch On", tagline: "Pressure, prizes and new numbers", scenarios: CATCH_ON },
  { id: 3, name: "Aware", tagline: "Friendly voices, hidden hooks", scenarios: AWARE },
  { id: 4, name: "Detect", tagline: "Look-alikes and slow cons", scenarios: DETECT },
  { id: 5, name: "Stay Woke", tagline: "Real looks fake, fake looks real", scenarios: STAY_WOKE },
];

/** Stars for a finished level: 0 below the pass mark, 3 for a clean sheet. */
export function starsFor(score: number): 0 | 1 | 2 | 3 {
  if (score >= 10) return 3;
  if (score >= 9) return 2;
  return score >= SCAM_PASS_SCORE ? 1 : 0;
}

export type ScamBest = Partial<Record<ScamLevelId, number>>;

/** Level 1 is open; each later level opens once the one before it is passed. */
export function isLevelUnlocked(level: ScamLevelId, best: ScamBest): boolean {
  return level === 1 || (best[(level - 1) as ScamLevelId] ?? 0) >= SCAM_PASS_SCORE;
}
