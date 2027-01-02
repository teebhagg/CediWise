import {
  DEFAULT_LOGO_URL,
  DEFAULT_SENDER_NAME,
  renderLetter,
} from "@/supabase-functions/send-email-campaign/letterhead";

interface EmailPreviewProps {
  subject: string;
  html: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  recipientName?: string | null;
  /** Newsletters carry an unsubscribe link. */
  newsletter?: boolean;
  /** When the email was created. Today if it has not been sent. */
  date?: string;
}

/** The letter exactly as it is sent. The empty sandbox blocks scripts, forms and navigation. */
export function EmailPreview({ subject, html, ctaLabel, ctaUrl, recipientName, newsletter, date }: EmailPreviewProps) {
  const letter = renderLetter({
    subject,
    bodyHtml: html,
    bodyText: "",
    ctaLabel,
    ctaUrl,
    recipientName,
    senderName: DEFAULT_SENDER_NAME,
    logoUrl: DEFAULT_LOGO_URL,
    date: date ?? new Date().toISOString(),
    unsubscribeUrl: newsletter ? "https://cediwise.app" : null,
  });
  return (
    <iframe
      title="Email preview"
      sandbox=""
      srcDoc={letter.html}
      className="h-[36rem] w-full rounded-lg border bg-white"
    />
  );
}
