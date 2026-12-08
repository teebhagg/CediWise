"use server";

import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScrapedTaxSourcePreview } from "@/lib/tax-source-types";

export async function fetchTaxSourcePreview() {
  await requireAdminActionUser();
  const { data, error } = await createAdminClient().functions.invoke<ScrapedTaxSourcePreview>("tax-source-preview", {
    body: {},
  });
  if (error) {
    let message = error.message;
    const responseContext = error.context as { clone?: () => Response; status?: number } | undefined;
    if (responseContext && typeof responseContext.clone === "function") {
      try {
        const payload: unknown = await responseContext.clone().json();
        if (payload && typeof payload === "object") {
          if ("error" in payload && typeof payload.error === "string") message = payload.error;
          else if ("message" in payload && typeof payload.message === "string") message = payload.message;
          else if ("msg" in payload && typeof payload.msg === "string") message = payload.msg;
        }
      } catch {
        // Keep the sanitized Supabase function error when the response body is not JSON.
      }
    }
    if (message === error.message && Number.isInteger(responseContext?.status)) {
      message = `${message} (HTTP ${responseContext?.status})`;
    }
    return { error: message.slice(0, 240) };
  }
  if (!data) return { error: "Official source retrieval returned no preview." };
  return { data };
}
