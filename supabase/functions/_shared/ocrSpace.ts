export type OCRSpaceResult = {
  OCRExitCode?: string | number;
  IsErroredOnProcessing?: boolean;
  ParsedResults?: Array<{ FileParseExitCode?: string | number; ParsedText?: string | null }>;
};

export function readOCRSpaceText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    throw new Error("ocr_invalid_response");
  }

  const result = payload as OCRSpaceResult;
  if (result.IsErroredOnProcessing === true || Number(result.OCRExitCode) !== 1) {
    throw new Error(Number(result.OCRExitCode) === 2 ? "ocr_partial_result" : "ocr_processing_failed");
  }
  if (!Array.isArray(result.ParsedResults) || result.ParsedResults.length === 0) {
    throw new Error("ocr_invalid_response");
  }
  if (result.ParsedResults.some((item) => Number(item.FileParseExitCode) !== 1 || typeof item.ParsedText !== "string")) {
    throw new Error("ocr_partial_result");
  }

  const text = result.ParsedResults
    .map((item) => item.ParsedText ?? "")
    .join("\n")
    .trim();

  if (!text) throw new Error("ocr_no_text");
  return text.slice(0, 30_000);
}

export function hasMatchingImageSignature(bytes: Uint8Array, contentType: string): boolean {
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  switch (contentType) {
    case "image/jpeg": return startsWith(0xff, 0xd8, 0xff);
    case "image/png": return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/gif": return new TextDecoder().decode(bytes.subarray(0, 6)).startsWith("GIF8");
    case "image/tiff": return startsWith(0x49, 0x49, 0x2a, 0x00) || startsWith(0x4d, 0x4d, 0x00, 0x2a);
    case "image/bmp": return startsWith(0x42, 0x4d);
    default: return false;
  }
}

export async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!body) throw new Error("image_required");

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("image_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
