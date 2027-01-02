"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  SmsAudienceType,
  SmsRecipientInput,
  SmsSource,
} from "@/lib/actions/sms";
import { queueSmsCampaign, resumeSmsCampaign } from "@/lib/actions/sms";
import {
  getRemainingChars,
  getSegmentCount,
  SINGLE_SMS_LIMIT,
  SMS_TEMPLATE_GROUPS,
  smsTemplate,
  type SmsTemplateId,
} from "@/components/sms/sms-template-data";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface SmsComposerDialogProps {
  /** Leave out when `open` is set by the parent. */
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  recipients?: Array<SmsRecipientInput>;
  audienceType: SmsAudienceType;
  source: SmsSource;
  initialTemplate?: SmsTemplateId;
  title?: string;
  description?: string;
  triggerVariant?: "default" | "outline" | "ghost";
  triggerSize?: "sm" | "default";
  onSent?: () => void;
}

export function SmsComposerDialog({
  triggerLabel,
  open: controlledOpen,
  onOpenChange,
  recipients = [],
  audienceType,
  source,
  initialTemplate = "general_update",
  title = "Send SMS",
  description = "Send an SMS message to phone-auth users.",
  triggerVariant = "outline",
  triggerSize = "sm",
  onSent,
}: SmsComposerDialogProps) {
  const router = useRouter();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [templateId, setTemplateId] = useState<SmsTemplateId>(initialTemplate);
  const [message, setMessage] = useState(smsTemplate(initialTemplate).message);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  function applyTemplate(id: SmsTemplateId) {
    setTemplateId(id);
    setMessage(smsTemplate(id).message);
  }

  const segmentCount = getSegmentCount(message);
  const remainingChars = getRemainingChars(message);
  const isOverLimit = message.length > SINGLE_SMS_LIMIT * 3;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!message.trim()) {
      setError("Message is required.");
      return;
    }

    if (message.length > 459) {
      setError("Message is too long (max 459 characters for 3-segment SMS).");
      return;
    }

    if (recipients.length > 1 && !confirming) {
      setConfirming(true);
      return;
    }

    setLoading(true);
    let created = false;
    try {
      const result = await queueSmsCampaign({
        templateKey: smsTemplate(templateId).templateKey,
        message: message.trim(),
        audienceType,
        recipients: recipients.filter((r) => r.phone),
        source,
      });

      created = true;
      if (result.stopped) throw new Error("Sending stopped");

      let { successCount, failureCount, remaining } = result;
      while (remaining > 0) {
        setProgress(`Processed ${result.queued - remaining} of ${result.queued}. Keep this open.`);
        const next = await resumeSmsCampaign(result.campaignId);
        const stalled = next.remaining >= remaining;
        ({ successCount, failureCount, remaining } = next);
        if (stalled) break;
      }

      const problems = [
        failureCount > 0 ? `${failureCount} failed` : null,
        remaining > 0 ? `${remaining} still waiting` : null,
      ].filter(Boolean).join(", ");
      setSuccess(`${successCount} of ${result.queued} SMS sent${problems ? ` (${problems})` : ""}.`);
      router.refresh();
      onSent?.();
    } catch (submitError) {
      // Once the campaign exists, sending again here would message people twice.
      if (created) {
        setSuccess("Sending stopped part-way. Continue it from the SMS page.");
        router.refresh();
      } else {
        setError(
          submitError instanceof Error ? submitError.message : "Failed to queue SMS campaign."
        );
      }
    } finally {
      setLoading(false);
      setConfirming(false);
      setProgress(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (loading) return;
        setOpen(nextOpen);
        setConfirming(false);
        setError(null);
        setSuccess(null);
      }}
    >
      {triggerLabel ? (
        <DialogTrigger render={<Button variant={triggerVariant} size={triggerSize} />}>
          {triggerLabel}
        </DialogTrigger>
      ) : null}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="sms-template">Template</FieldLabel>
              <Select
                items={SMS_TEMPLATE_GROUPS.flatMap((group) => group.items)}
                value={templateId}
                onValueChange={(value) => {
                  if (!value) return;
                  applyTemplate(value as SmsTemplateId);
                }}
              >
                <SelectTrigger id="sms-template">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SMS_TEMPLATE_GROUPS.map((group) => (
                    <SelectGroup key={group.label}>
                      <SelectLabel>{group.label}</SelectLabel>
                      {group.items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="sms-message">
                Message
                <span className="ml-2 text-xs text-muted-foreground">
                  {segmentCount} segment{segmentCount !== 1 ? "s" : ""}
                </span>
              </FieldLabel>
              <textarea
                id="sms-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                maxLength={459}
                rows={4}
                className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
                placeholder="Type your message here..."
              />
              <p className="text-xs text-muted-foreground">{"{{name}}"} becomes each customer&apos;s name.</p>
              <div className="mt-1 flex items-center justify-between text-xs">
                <span
                  className={
                    remainingChars < 0
                      ? "text-destructive"
                      : remainingChars < 30
                        ? "text-warning"
                        : "text-muted-foreground"
                  }
                >
                  {remainingChars < 0
                    ? `${Math.abs(remainingChars)} over limit`
                    : `${remainingChars} characters remaining`}
                </span>
                <span className="text-muted-foreground">
                  {message.length}/459
                </span>
              </div>
            </Field>

            {recipients.length > 0 ? (
              <Field>
                <FieldLabel>Recipients ({recipients.length})</FieldLabel>
                <div className="flex flex-wrap gap-2 rounded-lg border bg-muted/20 p-2">
                  {recipients.slice(0, 5).map((recipient, i) => (
                    <Badge key={i} variant="secondary">
                      {recipient.phone}
                    </Badge>
                  ))}
                  {recipients.length > 5 && (
                    <Badge variant="outline">
                      +{recipients.length - 5} more
                    </Badge>
                  )}
                </div>
              </Field>
            ) : null}
          </FieldGroup>

          {error ? <FieldError>{error}</FieldError> : null}
          {success ? <p role="status" className="text-sm font-medium">{success}</p> : null}
          {progress ? <p role="status" className="text-sm text-muted-foreground">{progress}</p> : null}
          {confirming && !loading ? (
            <p role="alert" className="text-sm font-medium">
              Send this to {recipients.length} people? That is about {recipients.length * segmentCount} billed
              SMS, and long names can add more.
            </p>
          ) : null}
          <DialogFooter>
            {success ? (
              <Button type="button" onClick={() => { setOpen(false); setSuccess(null); }}>Done</Button>
            ) : (
              <>
                {confirming && !loading ? (
                  <Button type="button" variant="outline" onClick={() => setConfirming(false)}>Back</Button>
                ) : null}
                <Button type="submit" disabled={loading || isOverLimit}>
                  {loading ? "Sending…" : confirming ? "Confirm and send" : "Send SMS"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
