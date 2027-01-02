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
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  EmailAudienceType,
  EmailRecipientInput,
  EmailSource,
  EmailTemplateKey,
} from "@/lib/actions/emails";
import { queueEmailCampaign, resumeEmailCampaign } from "@/lib/actions/emails";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EmailPreview } from "./email-preview";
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
  initialTemplate?: EmailTemplateKey;
  /** Kept when the template changes, so a reply stays in its thread. */
  initialSubject?: string;
  title?: string;
  description?: string;
  triggerVariant?: "default" | "outline" | "ghost";
  triggerSize?: "sm" | "default";
  onSent?: () => void;
  contextChips?: Array<string>;
}

const templateOptions: Array<{ label: string; value: EmailTemplateKey }> = [
  { label: "General update", value: "general_update" },
  { label: "New update (App)", value: "app_update" },
  { label: "Checking in (Satisfaction)", value: "customer_checkin" },
  { label: "Support response", value: "support_response" },
  { label: "Feedback follow-up", value: "feedback_followup" },
  { label: "Educational Tip", value: "educational_tip" },
  { label: "Maintenance Notice", value: "maintenance_notice" },
  { label: "Join Beta", value: "join_beta" },
];

const templateDefaults: Record<EmailTemplateKey, { subject: string; html: string; ctaLabel?: string; ctaUrl?: string }> = {
  general_update: {
    subject: "A quick update from CediWise",
    html: "<p>Thanks for being part of CediWise. We wanted to share a quick update with you.</p>",
  },
  app_update: {
    subject: "New features are now available on CediWise!",
    html: "<p>We've just released a new update for CediWise with improved features to help you manage your money better. Update your app now to enjoy the latest improvements.</p><p>Android App: <a href='https://play.google.com/store/apps/details?id=com.cediwise.app'>Play Store</a>. iOS coming soon.</p><p>Don't forget to leave feedback, it helps us improve the application for you. Leave your feedback at <a href='https://cediwise.app/feedback'>CediWise Feedback :)</a></p>",
    ctaLabel: "Update App Now",
    ctaUrl: "https://play.google.com/store/apps/details?id=com.cediwise.app",
  },
  customer_checkin: {
    subject: "How is your experience with CediWise so far?",
    html: "<p>We're checking in to see how your experience with CediWise has been. Your satisfaction is our priority, and we'd love to hear if there's anything we can do to help you reach your financial goals faster.</p>",
    ctaLabel: "Share Feedback",
    ctaUrl: "https://cediwise.app",
  },
  support_response: {
    subject: "CediWise support update",
    html: "<p>Thanks for reaching out. Here is an update from our support team.</p>",
  },
  feedback_followup: {
    subject: "Thanks for your feedback on CediWise",
    html: "<p>Thank you for sharing your feedback. Your input helps us improve CediWise.</p>",
  },
  educational_tip: {
    subject: "A quick tip for your financial growth",
    html: "<p>Did you know that small consistent habits lead to big financial shifts? Here's a quick tip from our team to help you stay on track this week.</p>",
    ctaLabel: "Read More Tips",
    ctaUrl: "https://cediwise.app/blog",
  },
  maintenance_notice: {
    subject: "Scheduled Maintenance: CediWise App",
    html: "<p>We'll be performing a quick system maintenance to keep things running smoothly. The app might be temporarily unavailable during this period. We apologize for any inconvenience.</p>",
  },
  join_beta: {
    subject: "Join the CediWise Beta in 2 minutes",
    html: "<p>Thanks for your interest in the CediWise project, the mobile app is now available for closed testing in the Play Store (Beta).</p><h2>How to join</h2><ol><li>Click Join beta in the CediWise Website.</li><li>Join the CediWise Test Group on Google Group.</li><li>After joining the Group Opt In for Closed testing to download the app.</li></ol><p>If access fails, reply to this email and we will help you quickly.</p>",
    ctaLabel: "Join CediWise Beta",
    ctaUrl: "https://cediwise.app",
  },
};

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
  const [templateKey, setTemplateKey] = useState<EmailTemplateKey>(initialTemplate);
  const [subject, setSubject] = useState(initialSubject ?? templateDefaults[initialTemplate].subject);
  const [messageBodyHtml, setMessageBodyHtml] = useState(templateDefaults[initialTemplate].html);
  const [messageBodyText, setMessageBodyText] = useState(htmlToPlainText(templateDefaults[initialTemplate].html));
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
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

  function applyTemplate(nextTemplate: EmailTemplateKey) {
    const next = templateDefaults[nextTemplate];
    setTemplateKey(nextTemplate);
    if (!initialSubject) setSubject(next.subject);
    setMessageBodyHtml(next.html);
    setMessageBodyText(htmlToPlainText(next.html));
    setCtaLabel(next.ctaLabel || "");
    setCtaUrl(next.ctaUrl || "");
  }

  function insertReply(html: string) {
    // Anything the admin has written stays; only ready-made text is replaced.
    const untouched = !messageBodyText.trim() ||
      [templateDefaults[templateKey].html, ...SAVED_REPLIES.map((reply) => reply.html)]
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
        templateKey,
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

      let { failed, remaining, skipped } = result;
      while (remaining > 0) {
        setProgress(`Processed ${result.queued - remaining} of ${people(result.queued)}. Keep this open.`);
        const next = await resumeEmailCampaign(result.campaignId);
        failed += next.failed;
        skipped += next.skipped;
        // Stop if a batch makes no progress; the campaign page can continue it.
        if (next.remaining >= remaining) break;
        remaining = next.remaining;
      }

      const notes = [
        failed > 0 ? `${failed} failed` : null,
        remaining > 0 ? `${remaining} still waiting` : null,
      ].filter(Boolean).join(", ");
      setSuccess(notes
        ? `Finished with problems: ${notes}. Open the email under Emails to continue or retry.`
        : `Sent to ${people(result.queued - skipped)}.${skipped > 0 ? ` Skipped ${people(skipped)} who can't be emailed.` : ""}${result.caseMovedToWaiting ? " The case is now waiting on the customer." : ""}`);
      router.refresh();
      onSent?.();
    } catch (submitError) {
      // Once the campaign exists, sending again here would email people twice.
      if (created) {
        setSuccess("Sending stopped part-way. Open the email under Emails to continue.");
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
                items={templateOptions}
                value={templateKey}
                onValueChange={(value) => {
                  if (!value) return;
                  applyTemplate(value as EmailTemplateKey);
                }}
              >
                <SelectTrigger id="email-template">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {templateOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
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

            {mode === "edit" && templateKey === "support_response" ? (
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
                <EmailPreview subject={subject} html={messageBodyHtml} ctaLabel={ctaLabel} ctaUrl={ctaUrl} />
              </Field>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="email-cta-label">CTA label (optional)</FieldLabel>
                <Input
                  id="email-cta-label"
                  value={ctaLabel}
                  onChange={(event) => setCtaLabel(event.target.value)}
                  maxLength={40}
                  placeholder="Open CediWise"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="email-cta-url">CTA URL (optional)</FieldLabel>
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
