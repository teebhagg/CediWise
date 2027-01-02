"use client";

import { useQuickActions } from "@/components/quick-actions/store";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Opens the new-case form when another page linked here with something to attach. */
export function OpenLinkedCase(target: { userId?: string; feedbackId?: string; websiteReportId?: string }) {
  const router = useRouter();
  const { userId, feedbackId, websiteReportId } = target;
  useEffect(() => {
    useQuickActions.getState().start("case", { userId, feedbackId, websiteReportId });
    // Without this, a refresh or the Back button would open the form again.
    router.replace("/support-cases", { scroll: false });
  }, [router, userId, feedbackId, websiteReportId]);
  return null;
}
