/**
 * Practice messages for the "Real or Scam?" game. All are made up.
 * "genuine" ones assume the reader did the action the message describes.
 */
export type ScamVerdict = "scam" | "genuine";

export type ScamMessage = {
  id: string;
  verdict: ScamVerdict;
  sender: string;
  message: string;
  clue: string;
};

export const SCAM_ROUND_SIZE = 8;

export const SCAM_MESSAGES: ScamMessage[] = [
  {
    id: "msg-01",
    verdict: "scam",
    sender: "024 000 1111",
    message: "You have received GHS 500.00 from KWAME B. Your new balance is GHS 512.40.",
    clue: "A payment alert from an ordinary phone number is a warning sign. Check your balance in your own menu.",
  },
  {
    id: "msg-02",
    verdict: "scam",
    sender: "PromoDesk",
    message: "Congratulations! You won GHS 5,000. Send GHS 50 processing fee to claim today.",
    clue: "Real prizes do not ask you to pay first.",
  },
  {
    id: "msg-03",
    verdict: "scam",
    sender: "Unknown caller",
    message: "Good afternoon, I am calling from your network. To protect your wallet, kindly read me the code we just sent.",
    clue: "Polite callers can still be thieves. Never read out a code.",
  },
  {
    id: "msg-04",
    verdict: "scam",
    sender: "055 000 2222",
    message: "Sorry, I sent GHS 200 to you by mistake. Please send it back, my child is sick.",
    clue: "Do not send money. Check your balance and let your provider handle any reversal.",
  },
  {
    id: "msg-05",
    verdict: "scam",
    sender: "InvestPro",
    message: "Put in GHS 1,000 and receive 30% every month. Limited slots, join before Friday.",
    clue: "Very high, regular returns and a rush to join are classic signs.",
  },
  {
    id: "msg-06",
    verdict: "scam",
    sender: "Text message",
    message: "Your wallet will be blocked tonight. Tap this link and enter your PIN to keep it open.",
    clue: "Urgency, a link and a PIN request together mean fraud.",
  },
  {
    id: "msg-07",
    verdict: "scam",
    sender: "HR Recruiter",
    message: "You are hired! Pay GHS 150 for your uniform and medical form before you start.",
    clue: "Be very wary of a job that asks you to pay first.",
  },
  {
    id: "msg-08",
    verdict: "scam",
    sender: "Unknown number",
    message: "Hello Auntie, it is me. This is my new number. Please send GHS 300 quickly, I will explain later.",
    clue: "Call the person on the number you already have before sending anything.",
  },
  {
    id: "msg-09",
    verdict: "scam",
    sender: "Loan Agent",
    message: "Your loan of GHS 10,000 is approved. Send GHS 200 insurance fee to release it.",
    clue: "An upfront fee to release a loan is a common trick.",
  },
  {
    id: "msg-10",
    verdict: "scam",
    sender: "Parcel Office",
    message: "A parcel from abroad is waiting for you. Pay GHS 80 clearance to this MoMo number.",
    clue: "Confirm with the courier yourself. Do not pay a number sent by message.",
  },
  {
    id: "msg-11",
    verdict: "genuine",
    sender: "Your bank",
    message: "Your one-time code is 000000. Do not share it with anyone, including bank staff.",
    clue: "A code warning you not to share it is normal, if you asked for it. If you did not, contact your bank.",
  },
  {
    id: "msg-12",
    verdict: "genuine",
    sender: "Your wallet",
    message: "Cash out of GHS 100.00 completed at the agent you visited. Fee shown. Balance GHS 240.00.",
    clue: "It matches something you just did and asks for nothing. Still check your balance.",
  },
  {
    id: "msg-13",
    verdict: "genuine",
    sender: "Your bank",
    message: "We will never ask for your PIN. For help, visit a branch or use the number on your card.",
    clue: "It asks for nothing and sends you to channels you already trust.",
  },
  {
    id: "msg-14",
    verdict: "genuine",
    sender: "Your wallet",
    message: "You paid GHS 35.00 to the shop you just bought from. Balance GHS 180.50.",
    clue: "It records your own purchase and asks you to do nothing.",
  },
  {
    id: "msg-15",
    verdict: "genuine",
    sender: "Your employer",
    message: "Payslips for this month are ready in the usual staff portal. No action is needed by phone.",
    clue: "No link, no fee and no secret. Open the portal the way you always do.",
  },
  {
    id: "msg-16",
    verdict: "genuine",
    sender: "Susu group",
    message: "Reminder: this week's contribution is due Friday, as agreed. Record it on your card.",
    clue: "It matches an agreement you made and asks for nothing secret.",
  },
];

/** A shuffled round with equal numbers of scam and genuine messages. */
export function pickScamRound(random: () => number = Math.random): ScamMessage[] {
  const shuffle = (items: ScamMessage[]) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const k = Math.floor(random() * (i + 1));
      [copy[i], copy[k]] = [copy[k], copy[i]];
    }
    return copy;
  };
  const half = SCAM_ROUND_SIZE / 2;
  const take = (verdict: ScamVerdict) =>
    shuffle(SCAM_MESSAGES.filter((item) => item.verdict === verdict)).slice(0, half);
  return shuffle([...take("scam"), ...take("genuine")]);
}
