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
import { Input } from "@/components/ui/input";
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
  EmailAudienceType,
  EmailRecipientInput,
  EmailSource,
} from "@/lib/actions/emails";
import { queueEmailCampaign, resumeEmailCampaign } from "@/lib/actions/emails";
import { formatResumeTime } from "@/lib/emails/labels";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EmailPreview } from "./email-preview";
import { EMAIL_TEMPLATE_GROUPS, EMAIL_TEMPLATES, type EmailTemplateId } from "./email-templates";
import { RichEmailEditor } from "./rich-email-editor";
import { SAVED_REPLIES } from "./saved-replies";

interface EmailComposerDialogProps {
  /** Leave out when `open` is set by the parent. */
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  recipients?: Array<EmailRecipientInput>;
  lockedRecipients?: boolean;
  audienceType: EmailAudienceType;
  source: EmailSource;
  sourceFeedbackId?: string;
  supportCaseId?: string;
  websiteReportId?: string;
  /** Shown instead of a recipient list when the server looks up the address. */
  recipientLabel?: string;
  initialTemplate?: EmailTemplateId;
  /** Kept when the template changes, so a reply stays in its thread. */
  initialSubject?: string;
  title?: string;
  description?: string;
  triggerVariant?: "default" | "outline" | "ghost";
  triggerSize?: "sm" | "default";
  onSent?: () => void;
  contextChips?: Array<string>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function htmlToPlainText(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** The editor rewrites markup slightly, so compare the words only. */
const comparable = (html: string) => htmlToPlainText(html).replace(/\s+/g, "");

function people(count: number) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? "person" : "people"}`;
}

const VISIBLE_RECIPIENTS = 20;

function dedupeRecipients(input: Array<EmailRecipientInput>) {
  const map = new Map<string, EmailRecipientInput>();
  for (const recipient of input) {
    const email = normalizeEmail(recipient.email);
    if (!EMAIL_REGEX.test(email)) continue;
    if (!map.has(email)) {
      map.set(email, {
        userId: recipient.userId,
        newsletterSubscriberId: recipient.newsletterSubscriberId,
        email,
        name: recipient.name?.trim() || undefined,
      });
    }
  }
  return Array.from(map.values());
}

export function EmailComposerDialog({
  triggerLabel,
  open: controlledOpen,
  onOpenChange,
  recipients = [],
  lockedRecipients = false,
  audienceType,
  source,
  sourceFeedbackId,
  supportCaseId,
  websiteReportId,
  recipientLabel,
  initialTemplate = "general_update",
  initialSubject,
  title = "Send email",
  description = "Compose a branded email using CediWise templates.",
  triggerVariant = "outline",
  triggerSize = "sm",
  onSent,
  contextChips = [],
}: EmailComposerDialogProps) {
  const router = useRouter();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [templateId, setTemplateId] = useState<EmailTemplateId>(initialTemplate);
  const [subject, setSubject] = useState(initialSubject ?? EMAIL_TEMPLATES[initialTemplate].subject);
  const [messageBodyHtml, setMessageBodyHtml] = useState(EMAIL_TEMPLATES[initialTemplate].html);
  const [messageBodyText, setMessageBodyText] = useState(htmlToPlainText(EMAIL_TEMPLATES[initialTemplate].html));
  const [ctaLabel, setCtaLabel] = useState(EMAIL_TEMPLATES[initialTemplate].ctaLabel ?? "");
  const [ctaUrl, setCtaUrl] = useState(EMAIL_TEMPLATES[initialTemplate].ctaUrl ?? "");
  const [manualRecipients, setManualRecipients] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const resolvedOnServer = audienceType === "newsletter" || !!recipientLabel;

  const fixedRecipients = useMemo(() => dedupeRecipients(recipients), [recipients]);

  const combinedRecipients = useMemo(() => {
    if (lockedRecipients) return fixedRecipients;

    const manual = manualRecipients
      .split(/[\n,;]+/)
      .map((email) => normalizeEmail(email))
      .filter(Boolean)
      .map((email) => ({ email } as EmailRecipientInput));

    return dedupeRecipients([...fixedRecipients, ...manual]);
  }, [fixedRecipients, lockedRecipients, manualRecipients]);

  function applyTemplate(nextTemplate: EmailTemplateId) {
    const next = EMAIL_TEMPLATES[nextTemplate];
    setTemplateId(nextTemplate);
    if (!initialSubject) setSubject(next.subject);
    setMessageBodyHtml(next.html);
    setMessageBodyText(htmlToPlainText(next.html));
    setCtaLabel(next.ctaLabel || "");
    setCtaUrl(next.ctaUrl || "");
  }

  function insertReply(html: string) {
    // Anything the admin has written stays; only ready-made text is replaced.
    const untouched = !messageBodyText.trim() ||
      [EMAIL_TEMPLATES[templateId].html, ...SAVED_REPLIES.map((reply) => reply.html)]
        .some((ready) => comparable(ready) === comparable(messageBodyHtml));
    const next = untouched ? html : `${messageBodyHtml}${html}`;
    setMessageBodyHtml(next);
    setMessageBodyText(htmlToPlainText(next));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!resolvedOnServer && combinedRecipients.length === 0) {
      setError("Add at least one valid recipient email.");
      return;
    }

    if (!messageBodyText.trim()) {
      setError("Message body is required.");
      return;
    }

    const isBulk = audienceType === "newsletter" || (!recipientLabel && combinedRecipients.length > 1);
    if (isBulk && !confirming) {
      setConfirming(true);
      return;
    }

    setLoading(true);
    let created = false;
    try {
      const result = await queueEmailCampaign({
        templateKey: EMAIL_TEMPLATES[templateId].templateKey,
        subject,
        messageBodyHtml,
        messageBodyText,
        messageBody: messageBodyText,
        ctaLabel: ctaLabel || null,
        ctaUrl: ctaUrl || null,
        audienceType,
        recipients: combinedRecipients,
        source,
        sourceFeedbackId: sourceFeedbackId ?? null,
        supportCaseId: supportCaseId ?? null,
        websiteReportId: websiteReportId ?? null,
      });
      created = true;
      if (result.stopped) throw new Error("Sending stopped");

      let { sent, failed, remaining, skipped, pausedUntil } = result;
      while (remaining > 0 && !pausedUntil) {
        setProgress(`Processed ${result.queued - remaining} of ${people(result.queued)}. Keep this open.`);
        const next = await resumeEmailCampaign(result.campaignId);
        sent = next.sent;
        failed += next.failed;
        skipped += next.skipped;
        pausedUntil = next.pausedUntil;
        // Stop if a batch makes no progress; the campaign page can continue it.
        if (next.remaining >= remaining) break;
        remaining = next.remaining;
      }

      const notes = [
        failed > 0 ? `${failed} failed` : null,
        remaining > 0 ? `${remaining} pending` : null,
      ].filter(Boolean).join(", ");
      setSuccess(pausedUntil
        ? `Today's email limit is reached: ${sent} sent, ${notes}. Sending continues by itself on ${formatResumeTime(pausedUntil)}. You can close this.`
        : notes
        ? `Finished with problems: ${notes}. Open the email under Emails to continue or retry.`
        : `Sent to ${people(result.queued - skipped)}.${skipped > 0 ? ` Skipped ${people(skipped)} who can't be emailed.` : ""}${result.caseMovedToWaiting ? " The case is now waiting on the customer." : ""}`);
      router.refresh();
      onSent?.();
    } catch (submitError) {
      // Once the campaign exists, sending again here would email people twice.
      if (created) {
        setSuccess("Sending stopped part-way. It tries again by itself in about 10 minutes, or open the email under Emails to continue now.");
        router.refresh();
      } else {
        setError(submitError instanceof Error ? submitError.message : "Failed to queue email campaign.");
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
      <DialogContent className="sm:max-w-3xl max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {contextChips.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {contextChips.map((chip) => (
                <Badge key={chip} variant="outline">
                  {chip}
                </Badge>
              ))}
            </div>
          ) : null}

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email-template">Template</FieldLabel>
              <Select
                items={EMAIL_TEMPLATE_GROUPS.flatMap((group) => group.items)}
                value={templateId}
                onValueChange={(value) => {
                  if (!value) return;
                  applyTemplate(value as EmailTemplateId);
                }}
              >
                <SelectTrigger id="email-template">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMAIL_TEMPLATE_GROUPS.map((group) => (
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
              <FieldLabel htmlFor="email-subject">Subject</FieldLabel>
              <Input
                id="email-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                maxLength={160}
                required
              />
            </Field>

            <div className="flex items-center gap-2">
              <Button type="button" variant={mode === "edit" ? "default" : "outline"} size="sm" onClick={() => setMode("edit")}>
                Edit
              </Button>
              <Button type="button" variant={mode === "preview" ? "default" : "outline"} size="sm" onClick={() => setMode("preview")}>
                Preview
              </Button>
            </div>

            {mode === "edit" && templateId === "support_response" ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Saved replies">
                <span className="text-sm text-muted-foreground">Saved replies:</span>
                {SAVED_REPLIES.map((reply) => (
                  <Button key={reply.label} type="button" variant="outline" size="sm" onClick={() => insertReply(reply.html)}>
                    {reply.label}
                  </Button>
                ))}
              </div>
            ) : null}

            {mode === "edit" ? (
              <Field>
                <FieldLabel>Email body</FieldLabel>
                <p className="text-sm text-muted-foreground">The letterhead, the greeting with their name and the sign-off are added for you.</p>
                <RichEmailEditor
                  value={messageBodyHtml}
                  onChange={(html, text) => {
                    setMessageBodyHtml(html);
                    setMessageBodyText(text);
                  }}
                />
              </Field>
            ) : (
              <Field>
                <FieldLabel>Email preview</FieldLabel>
                <EmailPreview subject={subject} html={messageBodyHtml} ctaLabel={ctaLabel} ctaUrl={ctaUrl} recipientName={combinedRecipients[0]?.name} newsletter={audienceType === "newsletter"} />
              </Field>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="email-cta-label">Button text (optional)</FieldLabel>
                <Input
                  id="email-cta-label"
                  value={ctaLabel}
                  onChange={(event) => setCtaLabel(event.target.value)}
                  maxLength={40}
                  placeholder="Open CediWise"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="email-cta-url">Button link (optional)</FieldLabel>
                <Input
                  id="email-cta-url"
                  value={ctaUrl}
                  onChange={(event) => setCtaUrl(event.target.value)}
                  placeholder="https://cediwise.app"
                />
              </Field>
            </div>

            <Field>
              <FieldLabel>
                {audienceType === "newsletter"
                  ? "Recipients (active newsletter subscribers)"
                  : recipientLabel ? "Recipient" : `Recipients (${combinedRecipients.length})`}
              </FieldLabel>
              {recipientLabel ? <p className="text-sm">{recipientLabel}</p> : null}
              {fixedRecipients.length > 0 ? (
                <div className="flex flex-wrap gap-2 rounded-lg border bg-muted/20 p-2">
                  {fixedRecipients.slice(0, VISIBLE_RECIPIENTS).map((recipient) => (
                    <Badge key={recipient.email} variant="secondary">
                      {recipient.email}
                    </Badge>
                  ))}
                  {fixedRecipients.length > VISIBLE_RECIPIENTS ? (
                    <Badge variant="outline">+{fixedRecipients.length - VISIBLE_RECIPIENTS} more</Badge>
                  ) : null}
                </div>
              ) : null}

              {!lockedRecipients && !resolvedOnServer ? (
                <textarea
                  value={manualRecipients}
                  onChange={(event) => setManualRecipients(event.target.value)}
                  rows={3}
                  placeholder="Enter one or more emails separated by commas or new lines"
                  className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
                />
              ) : null}
            </Field>
          </FieldGroup>

          {error ? <FieldError>{error}</FieldError> : null}
          {success ? <p role="status" className="text-sm font-medium">{success}</p> : null}
          {progress ? <p role="status" className="text-sm text-muted-foreground">{progress}</p> : null}
          {confirming && !loading ? (
            <p role="alert" className="text-sm font-medium">
              {audienceType === "newsletter"
                ? "Send this to every active newsletter subscriber?"
                : `Send this to ${people(combinedRecipients.length)}?`}
              {" "}Sent emails can&apos;t be recalled.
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
                <Button type="submit" disabled={loading}>
                  {loading ? "Sending…" : confirming ? "Confirm and send" : "Send"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
