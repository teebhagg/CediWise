import { takeWords } from "@/utils/chatWordReveal";

describe("takeWords", () => {
  it("reveals one whole word with its trailing space", () => {
    expect(takeWords("Hello world", 1, false)).toEqual({ reveal: "Hello ", rest: "world" });
  });

  it("holds a partial word until its space arrives", () => {
    expect(takeWords("wor", 1, false)).toEqual({ reveal: "", rest: "wor" });
  });

  it("reveals a trailing partial word once the stream is done", () => {
    expect(takeWords("wor", 1, true)).toEqual({ reveal: "wor", rest: "" });
  });

  it("reveals several words per call when asked", () => {
    expect(takeWords("a b c d", 3, false)).toEqual({ reveal: "a b c ", rest: "d" });
  });

  it("keeps leading spaces with the next word", () => {
    expect(takeWords("  hi there", 1, false)).toEqual({ reveal: "  hi ", rest: "there" });
  });
});
