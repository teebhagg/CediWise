/**
 * "The Call": ten warning signs on a call from someone you cannot verify. Caller lines are
 * made up. Sources: docs/research/2026-12-19-ghana-phone-fraud.md
 */
export type CallSign = {
  id: string;
  /** What the caller says, or what you notice. */
  heard: string;
  sign: string;
  why: string;
  action: string;
};

export const CALL_SIGNS: CallSign[] = [
  {
    id: "code",
    heard: "“I've just sent you a code. Read it to me so I can secure your wallet.”",
    sign: "They ask for a code or PIN",
    why: "The code is the key to your money. Genuine staff never need it, however polite they sound.",
    action: "Share nothing. Hang up.",
  },
  {
    id: "prompt",
    heard: "“A prompt will pop up. Enter your PIN to cancel the wrong transaction.”",
    sign: "They want you to approve a prompt",
    why: "A PIN on a prompt approves a payment. It does not cancel or reverse one.",
    action: "Never approve what you did not start. Decline it.",
  },
  {
    id: "dial",
    heard: "“Just dial the short code I give you. It refreshes your line.”",
    sign: "They ask you to dial or press something",
    why: "A code can forward your calls to them, so when family ring to check on you, they never reach you.",
    action: "Dial nothing. Check forwarding with *#21#, and cancel it with ##002#.",
  },
  {
    id: "family",
    heard: "“It's me. I'm in trouble and this is a friend's phone. Send it now, don't tell anyone.”",
    sign: "Someone you love needs money, secretly",
    why: "Love and panic stop you checking. Secrecy keeps anyone else from stopping you.",
    action: "Agree a family code word now, and ask for it. Then call them on the number you already have.",
  },
  {
    id: "staff",
    heard: "“I'm calling from your mobile money regional office, on my work line.”",
    sign: "“Staff” on an ordinary number",
    why: "A job title costs nothing to say. An ordinary number is not your provider.",
    action: "End the call and ring your provider on its official number.",
  },
  {
    id: "knows",
    heard: "“Good morning, Ama. I see you sell shoes at Madina. This is about your account.”",
    sign: "They already know about you",
    why: "Names, work and interests are easy to collect from social media. Knowing them proves nothing.",
    action: "Treat a well-informed stranger as a stranger.",
  },
  {
    id: "stay",
    heard: "“Don't hang up. If this call drops, your account closes and I can't help you.”",
    sign: "They will not let you hang up",
    why: "Callers keep a second story ready, and a third, until you give in. Time on the line is their tool.",
    action: "Hang up mid-sentence. You owe them no goodbye.",
  },
  {
    id: "fear",
    heard: "“This is the police. Your number was used in a crime. Pay now or an officer comes today.”",
    sign: "Fear and a deadline",
    why: "Pressure to pay at once is how they stop you thinking. Do not argue or beg.",
    action: "Hang up and report it. Go to a police station yourself if worried.",
  },
  {
    id: "listing",
    heard: "You ring a restaurant number found online. “Approve the prompt to confirm your order.”",
    sign: "You called them, and it is still a scam",
    why: "Fraudsters post fake business numbers, so the victim makes the call and feels safe.",
    action: "Take numbers from the shop or its verified page. Check the name on the receiving account.",
  },
  {
    id: "sim",
    heard: "Someone calls about your SIM. Later your phone shows no network, while others are fine.",
    sign: "Your signal suddenly disappears",
    why: "Your number may have been moved to their SIM, so your codes now go to them.",
    action: "From another phone, ask your network and bank to block the SIM and wallet at once.",
  },
];

export const REPORT_LINES = [
  { name: "MTN MoMo fraud line", number: "419" },
  { name: "Cyber Security Authority", number: "292" },
] as const;
