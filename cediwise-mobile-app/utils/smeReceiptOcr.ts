import { supabase } from "@/utils/supabase";

export const SME_RECEIPT_OCR_MAX_BYTES = 1_000_000;
const SUPPORTED_RECEIPT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/tiff",
  "image/bmp",
]);

export type ReceiptImage = {
  uri: string;
  name: string;
  mimeType: string;
};

export async function recognizeSMEReceipt(image: ReceiptImage, confirmExternalProcessing: boolean): Promise<string> {
  if (confirmExternalProcessing !== true) {
    throw new Error("Confirm that this receipt image will be sent to OCR.space before scanning.");
  }
  if (!SUPPORTED_RECEIPT_TYPES.has(image.mimeType.toLowerCase())) {
    throw new Error("Unsupported image format. Choose a JPG, PNG, GIF, TIFF, or BMP image.");
  }
  if (!supabase) throw new Error("Receipt scanning is unavailable because the app is not connected.");

  const localResponse = await fetch(image.uri);
  if (!localResponse.ok) throw new Error("Could not read the selected receipt image.");
  const blob = await localResponse.blob();
  if (blob.size === 0) throw new Error("The selected receipt image is empty.");
  if (blob.size > SME_RECEIPT_OCR_MAX_BYTES) {
    throw new Error("The receipt image must be 1 MB or smaller.");
  }

  const { data, error } = await supabase.functions.invoke("sme-receipt-ocr", {
    body: blob,
    headers: {
      "Content-Type": image.mimeType.toLowerCase(),
    },
  });
  if (error) {
    const response = "context" in error ? error.context : null;
    let code = "";
    if (response instanceof Response) {
      try {
        const body: unknown = await response.json();
        if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
          code = body.error;
        }
      } catch {
        code = "";
      }
    }
    const messages: Record<string, string> = {
      unauthorized: "Your session has expired. Sign in again, then retry.",
      image_too_large: "The receipt image must be 1 MB or smaller.",
      unsupported_image_type: "Choose a JPG, PNG, GIF, TIFF, or BMP image.",
      invalid_image: "This file is not a valid supported image. Choose another image.",
      ocr_no_text: "No readable text was found. Enter the transaction manually.",
      ocr_partial_result: "Some of the receipt could not be read. Enter the transaction manually.",
      ocr_processing_failed: "The receipt could not be read. Enter the transaction manually.",
      feature_unavailable: "Receipt scanning is not enabled for this account yet.",
      service_unavailable: "Receipt scanning is not configured yet. Enter the transaction manually.",
      ocr_timeout: "Receipt scanning took too long. Try again or enter the transaction manually.",
      ocr_provider_unavailable: "Receipt scanning is temporarily unavailable. Try again or enter the transaction manually.",
      receipt_ocr_daily_limit_exceeded: "Today's receipt scan limit is reached. Enter the transaction manually or try again tomorrow.",
      receipt_ocr_monthly_limit_exceeded: "This month's receipt scan limit is reached. Enter the transaction manually or try again next month.",
      receipt_ocr_lifetime_limit_exceeded: "The receipt scan trial limit is reached. Enter the transaction manually.",
      receipt_ocr_provider_daily_limit_exceeded: "Today's shared OCR service limit is reached. Enter the transaction manually or try again tomorrow.",
      receipt_ocr_not_available: "Receipt scanning is not available for this account. Enter the transaction manually.",
    };
    throw new Error(messages[code] ?? "Receipt scanning failed. Check your connection and try again.");
  }
  if (!data || typeof data.text !== "string" || !data.text.trim()) {
    throw new Error("No readable text was found. Enter the transaction manually.");
  }
  return data.text;
}
