import { Badge } from "@/components/ui/badge";
import {
  SUPPORT_CASE_PRIORITY_LABELS,
  SUPPORT_CASE_STATUS_LABELS,
  type SUPPORT_CASE_PRIORITIES,
  type SUPPORT_CASE_STATUSES,
} from "@/lib/support-cases/constants";

const STATUS_TONES = { open: "info", in_progress: "success", waiting: "secondary", resolved: "outline", closed: "outline" } as const;
const PRIORITY_TONES = { low: "outline", normal: "outline", high: "warning", urgent: "destructive" } as const;

export function CaseStatusBadge({ status }: { status: (typeof SUPPORT_CASE_STATUSES)[number] }) {
  return <Badge variant={STATUS_TONES[status]}>{SUPPORT_CASE_STATUS_LABELS[status]}</Badge>;
}

export function CasePriorityBadge({ priority }: { priority: (typeof SUPPORT_CASE_PRIORITIES)[number] }) {
  return <Badge variant={PRIORITY_TONES[priority]}>{SUPPORT_CASE_PRIORITY_LABELS[priority]}{priority === "low" || priority === "normal" ? " priority" : ""}</Badge>;
}
