import { EMPTY_REPLY_TEXT, finishReply, replyText } from "@/utils/aiChatReply";

const card = { type: "action", text: "Check the details, then confirm to save it." } as never;

describe("chat reply text", () => {
  it("keeps the typing dots only while nothing has arrived", () => {
    expect(replyText({ text: " " })).toBe("");
    expect(replyText({ text: "Hello" })).toBe("Hello");
  });

  it("uses the card's wording when the reply has a card but no text", () => {
    expect(replyText({ text: " ", structured: card })).toBe("Check the details, then confirm to save it.");
  });

  it("never leaves a card without text loading, even if the card has no wording", () => {
    expect(replyText({ text: "", structured: { type: "action", text: "" } as never })).not.toBe("");
  });

  it("finishes a reply with its final wording, then whatever was streamed", () => {
    expect(finishReply(card, "draft")).toEqual({ text: "Check the details, then confirm to save it.", failed: false });
    expect(finishReply(null, "streamed")).toEqual({ text: "streamed", failed: false });
  });

  it("offers a retry when a reply ends with nothing", () => {
    expect(finishReply(null, " ")).toEqual({ text: EMPTY_REPLY_TEXT, failed: true });
  });
});
