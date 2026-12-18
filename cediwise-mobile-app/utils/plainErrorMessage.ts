import { getPlainLanguageErrorDescription } from "./plainLanguageErrors";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";
const MAX_LENGTH = 220;

/** Runtime, native, database and stack details that must never reach a user. */
const TECHNICAL = /exception|typeerror|referenceerror|rangeerror|syntaxerror|undefined|\bnull\b|\bstack\b|\.swift|\.kt\b|\.[jt]sx?:\d+|\bat \S+\s*\(|pgrst|\bsql\b|econn|ENOTFOUND|\[object |violates |constraint|invalid input syntax|relation "|column "|^[a-z0-9]+(?:_[a-z0-9]+)+$/i;

function messageOf(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return null;
}

/**
 * The text a user may see for an error. Network failures get the connection
 * message, domain messages pass through, and anything technical becomes the
 * generic message (or the caller's fallback).
 */
export function toUserFacingMessage(error: unknown, fallback: string = GENERIC_ERROR_MESSAGE): string {
  const raw = messageOf(error)?.trim();
  if (!raw) return fallback;
  const mapped = getPlainLanguageErrorDescription(raw) ?? raw;
  if (mapped !== raw) return mapped;
  if (TECHNICAL.test(raw)) return fallback;
  return raw.length > MAX_LENGTH ? fallback : raw;
}
