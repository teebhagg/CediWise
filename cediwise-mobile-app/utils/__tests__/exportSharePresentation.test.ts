import { presentAfterSheetSettles, SHEET_SETTLE_MS } from "../exportSharePresentation";

describe("presentAfterSheetSettles", () => {
  it("waits for the confirm sheet to settle before presenting the share sheet", async () => {
    const order: string[] = [];
    const wait = jest.fn(async (ms: number) => {
      order.push(`wait:${ms}`);
    });
    const present = jest.fn(async () => {
      order.push("present");
    });

    await presentAfterSheetSettles(present, wait);

    expect(wait).toHaveBeenCalledWith(SHEET_SETTLE_MS);
    expect(order).toEqual([`wait:${SHEET_SETTLE_MS}`, "present"]);
  });

  it("does not present when the settle wait fails", async () => {
    const present = jest.fn(async () => undefined);
    const wait = async () => {
      throw new Error("wait failed");
    };

    await expect(presentAfterSheetSettles(present, wait)).rejects.toThrow("wait failed");
    expect(present).not.toHaveBeenCalled();
  });

  it("returns the presentation result", async () => {
    const result = await presentAfterSheetSettles(async () => "shared", async () => undefined);
    expect(result).toBe("shared");
  });
});
