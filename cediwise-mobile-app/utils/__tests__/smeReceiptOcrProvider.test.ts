import { hasMatchingImageSignature, readOCRSpaceText } from "../../../supabase/functions/_shared/ocrSpace";

describe("OCR.Space response and image validation", () => {
  it("accepts only a complete successful response", () => {
    expect(readOCRSpaceText({
      OCRExitCode: "1",
      IsErroredOnProcessing: false,
      ParsedResults: [{ FileParseExitCode: "1", ParsedText: "GHS 25.00" }],
    })).toBe("GHS 25.00");
  });

  it("rejects partial OCR responses even when some text was read", () => {
    expect(() => readOCRSpaceText({
      OCRExitCode: "2",
      IsErroredOnProcessing: false,
      ParsedResults: [{ FileParseExitCode: "1", ParsedText: "GHS 25.00" }],
    })).toThrow("ocr_partial_result");
  });

  it("rejects malformed provider response shapes", () => {
    expect(() => readOCRSpaceText({ OCRExitCode: "1", ParsedResults: [null] })).toThrow();
    expect(() => readOCRSpaceText({ OCRExitCode: "1", ParsedResults: [] })).toThrow("ocr_invalid_response");
  });

  it("matches declared content type against image signatures", () => {
    expect(hasMatchingImageSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png")).toBe(true);
    expect(hasMatchingImageSignature(new Uint8Array([0xff, 0xd8, 0xff]), "image/png")).toBe(false);
  });
});
