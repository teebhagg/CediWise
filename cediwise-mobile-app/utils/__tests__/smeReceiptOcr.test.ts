import { recognizeSMEReceipt, SME_RECEIPT_OCR_MAX_BYTES } from "../smeReceiptOcr";
import { supabase } from "../supabase";

jest.mock("../supabase", () => ({ supabase: { functions: { invoke: jest.fn() } } }));

const invoke = supabase!.functions.invoke as jest.Mock;

describe("recognizeSMEReceipt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["synthetic receipt"]),
    }) as typeof fetch;
  });

  it("sends a size-bounded image to the authenticated Edge Function and returns OCR text", async () => {
    invoke.mockResolvedValue({ data: { text: "TOTAL GHS 25.00" }, error: null });

    await expect(recognizeSMEReceipt({
      uri: "file:///receipt.png",
      name: "receipt.png",
      mimeType: "image/png",
    }, true)).resolves.toBe("TOTAL GHS 25.00");

    expect(invoke).toHaveBeenCalledWith("sme-receipt-ocr", expect.objectContaining({
      headers: { "Content-Type": "image/png" },
    }));
    expect(invoke.mock.calls[0][1].body).toBeInstanceOf(Blob);
  });

  it("rejects unsupported files before upload", async () => {
    await expect(recognizeSMEReceipt({ uri: "file:///receipt.pdf", name: "receipt.pdf", mimeType: "application/pdf" }, true))
      .rejects.toThrow("Unsupported image format");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("rejects images over OCR.space's one-megabyte API limit", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new Uint8Array(SME_RECEIPT_OCR_MAX_BYTES + 1)]),
    }) as typeof fetch;

    await expect(recognizeSMEReceipt({ uri: "file:///large.png", name: "large.png", mimeType: "image/png" }, true))
      .rejects.toThrow("1 MB or smaller");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("surfaces provider no-text results as a manual-entry fallback", async () => {
    invoke.mockResolvedValue({ data: { text: "  " }, error: null });

    await expect(recognizeSMEReceipt({ uri: "file:///blank.png", name: "blank.png", mimeType: "image/png" }, true))
      .rejects.toThrow("Enter the transaction manually");
  });

  it("turns server quota exhaustion into a manual-entry message", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ error: "receipt_ocr_daily_limit_exceeded" }), { status: 429 }) },
    });

    await expect(recognizeSMEReceipt({ uri: "file:///receipt.png", name: "receipt.png", mimeType: "image/png" }, true))
      .rejects.toThrow("Today's receipt scan limit is reached. Enter the transaction manually");
  });

  it("requires explicit confirmation before the image leaves the device", async () => {
    await expect(recognizeSMEReceipt({ uri: "file:///receipt.png", name: "receipt.png", mimeType: "image/png" }, false))
      .rejects.toThrow("will be sent to OCR.space");
    expect(global.fetch).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });
});
