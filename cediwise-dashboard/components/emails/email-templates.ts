import type { EmailTemplateKey } from "@/lib/actions/emails";
import { OUTREACH, OUTREACH_KEYS, type OutreachKey } from "@/lib/outreach/messages";

export type EmailTemplateId = EmailTemplateKey | OutreachKey;
type EmailTemplate = {
  label: string;
  /** What is stored with the campaign. */
  templateKey: EmailTemplateKey;
  subject: string;
  html: string;
  ctaLabel?: string;
  ctaUrl?: string;
};

const GENERAL: Record<EmailTemplateKey, EmailTemplate> = {
  general_update: {
    label: "General update",
    templateKey: "general_update",
    subject: "A quick update from CediWise",
    html: "<p>Thanks for being part of CediWise. We wanted to share a quick update with you.</p>",
  },
  app_update: {
    label: "New update (App)",
    templateKey: "app_update",
    subject: "New features are now available on CediWise!",
    html: "<p>We've just released a new update for CediWise with improved features to help you manage your money better. Update your app now to enjoy the latest improvements.</p><p>Android App: <a href='https://play.google.com/store/apps/details?id=com.cediwise.app'>Play Store</a>. iPhone App: <a href='https://apps.apple.com/gh/app/cediwise/id6761660784'>App Store</a>.</p><p>Don't forget to leave feedback, it helps us improve the application for you. Leave your feedback at <a href='https://cediwise.app/feedback'>CediWise Feedback :)</a></p>",
    ctaLabel: "Update App Now",
    ctaUrl: "https://play.google.com/store/apps/details?id=com.cediwise.app",
  },
  customer_checkin: {
    label: "Checking in (Satisfaction)",
    templateKey: "customer_checkin",
    subject: "How is your experience with CediWise so far?",
    html: "<p>We're checking in to see how your experience with CediWise has been. Your satisfaction is our priority, and we'd love to hear if there's anything we can do to help you reach your financial goals faster.</p>",
    ctaLabel: "Share Feedback",
    ctaUrl: "https://cediwise.app",
  },
  support_response: {
    label: "Support response",
    templateKey: "support_response",
    subject: "CediWise support update",
    html: "<p>Thanks for reaching out. Here is an update from our support team.</p>",
  },
  feedback_followup: {
    label: "Feedback follow-up",
    templateKey: "feedback_followup",
    subject: "Thanks for your feedback on CediWise",
    html: "<p>Thank you for sharing your feedback. Your input helps us improve CediWise.</p>",
  },
  educational_tip: {
    label: "Educational Tip",
    templateKey: "educational_tip",
    subject: "A quick tip for your financial growth",
    html: "<p>Did you know that small consistent habits lead to big financial shifts? Here's a quick tip from our team to help you stay on track this week.</p>",
    ctaLabel: "Read More Tips",
    ctaUrl: "https://cediwise.app/blog",
  },
  maintenance_notice: {
    label: "Maintenance Notice",
    templateKey: "maintenance_notice",
    subject: "Scheduled Maintenance: CediWise App",
    html: "<p>We'll be performing a quick system maintenance to keep things running smoothly. The app might be temporarily unavailable during this period. We apologize for any inconvenience.</p>",
  },
  join_beta: {
    label: "Join Beta",
    templateKey: "join_beta",
    subject: "Join the CediWise Beta in 2 minutes",
    html: "<p>Thanks for your interest in the CediWise project, the mobile app is now available for closed testing in the Play Store (Beta).</p><h2>How to join</h2><ol><li>Click Join beta in the CediWise Website.</li><li>Join the CediWise Test Group on Google Group.</li><li>After joining the Group Opt In for Closed testing to download the app.</li></ol><p>If access fails, reply to this email and we will help you quickly.</p>",
    ctaLabel: "Join CediWise Beta",
    ctaUrl: "https://cediwise.app",
  },
};

export const EMAIL_TEMPLATES = {
  ...GENERAL,
  ...Object.fromEntries(OUTREACH_KEYS.map((key) => {
    const { label, templateKey, email } = OUTREACH[key];
    return [key, { label, templateKey, ...email }];
  })),
} as Record<EmailTemplateId, EmailTemplate>;

const options = (keys: string[]) => keys.map((key) => ({ value: key, label: EMAIL_TEMPLATES[key as EmailTemplateId].label }));

export const EMAIL_TEMPLATE_GROUPS = [
  { label: "For a customer group", items: options(OUTREACH_KEYS) },
  { label: "General", items: options(Object.keys(GENERAL)) },
];
