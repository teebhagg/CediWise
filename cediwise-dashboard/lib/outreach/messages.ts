import type { EmailTemplateKey } from "@/lib/actions/emails";
import type { UsersListFilters } from "@/lib/actions/users";

export type OutreachKey = "trial_ended" | "no_profile" | "setup_unfinished" | "old_version" | "inactive";

type OutreachMessage = {
  /** Shown in the template lists. */
  label: string;
  /** The closest stored template type. The database accepts only its fixed list. */
  templateKey: EmailTemplateKey;
  /** The Users page filters that describe this group. */
  filters: UsersListFilters;
  email: { subject: string; html: string; ctaLabel?: string; ctaUrl?: string };
  /** `{{name}}` becomes the customer's name. */
  sms: string;
  push: { title: string; body: string; deepLink: string };
};

const ANDROID_URL = "https://play.google.com/store/apps/details?id=com.cediwise.app";
const IOS_URL = "https://apps.apple.com/gh/app/cediwise/id6761660784";
const STORE_LINKS = `<ul><li><a href="${ANDROID_URL}">Google Play</a> for Android</li><li><a href="${IOS_URL}">App Store</a> for iPhone</li></ul>`;

/**
 * Ready-written messages for each customer group. Admins edit them before sending.
 * The email design adds the greeting and the sign-off, so leave both out here.
 */
export const OUTREACH: Record<OutreachKey, OutreachMessage> = {
  trial_ended: {
    label: "Trial ended",
    templateKey: "general_update",
    filters: { subscriptionStatus: "trial_ended" },
    email: {
      subject: "Your CediWise free trial has ended",
      html: "<p>Thank you for trying CediWise. Your free trial has ended, so Smart Budget and SME Ledger are now locked on your account.</p><p>You can still use these on the Free plan:</p><ul><li>the income tax calculator</li><li>your paycheck breakdown</li></ul><p>To carry on with budgeting or your business ledger, open the app and choose a plan. You can pay by card or mobile money.</p><p>If something stopped you from getting value from the trial, reply to this email and tell us.</p>",
      ctaLabel: "See plans and prices",
      ctaUrl: "https://cediwise.app/pricing",
    },
    sms: "Hi {{name}}, your CediWise free trial has ended. Open the app to choose a plan and keep budgeting. Pay by card or MoMo. Plans: cediwise.app/pricing",
    push: {
      title: "Your free trial has ended",
      body: "Choose a plan to keep using Smart Budget and SME Ledger. Pay by card or mobile money.",
      deepLink: "/upgrade",
    },
  },
  no_profile: {
    label: "No profile yet",
    templateKey: "customer_checkin",
    filters: { profileStatus: "missing" },
    email: {
      subject: "Set up your CediWise profile",
      html: `<p>Thank you for joining CediWise. Your account is ready, but it doesn't have a profile yet, so we can't build your budget.</p><p>Here is how to set it up:</p><ol><li>Open CediWise on your phone and sign in.</li><li>Add your take-home pay and regular costs.</li><li>Check the budget we suggest and change anything you like.</li></ol><p>If you no longer have the app, you can get it here:</p>${STORE_LINKS}<p>Stuck on a step? Reply to this email and we'll help.</p>`,
    },
    sms: "Hi {{name}}, your CediWise account is ready but has no profile yet. Open the app and add your take-home pay to get your budget. Help: cediwise.app/contact",
    push: {
      title: "Set up your CediWise profile",
      body: "Add your take-home pay and regular costs, and we'll suggest a budget for you.",
      deepLink: "/vitals",
    },
  },
  setup_unfinished: {
    label: "Setup not finished",
    templateKey: "customer_checkin",
    filters: { profileStatus: "incomplete" },
    email: {
      subject: "Finish setting up your CediWise budget",
      html: "<p>You started setting up CediWise but didn't finish. Once you do, you'll have a budget based on your own pay and costs.</p><p>To finish, open CediWise on your phone and:</p><ul><li>add your take-home pay</li><li>add regular costs such as rent and utilities</li><li>check the budget we suggest and change anything you like</li></ul><p>If a question was unclear or something didn't work, reply to this email and tell us. We'll help you finish.</p>",
    },
    sms: "Hi {{name}}, your CediWise setup isn't finished. Open the app, add your pay and regular costs, and get your budget. Need help? cediwise.app/contact",
    push: {
      title: "Finish setting up your budget",
      body: "Add your pay and regular costs to see the budget we suggest for you.",
      deepLink: "/vitals",
    },
  },
  old_version: {
    label: "On an old version",
    templateKey: "app_update",
    filters: { versionStatus: "outdated" },
    email: {
      subject: "Please update your CediWise app",
      html: `<p>You're using an older version of CediWise. Updating gives you the latest features and fixes.</p><p>Update from your app store:</p>${STORE_LINKS}<p>If you don't see an Update button, close the store, open it again and search for CediWise.</p><p>Having trouble updating? Reply to this email with your phone model and we'll help.</p>`,
    },
    sms: "Hi {{name}}, a newer version of CediWise is ready with the latest features and fixes. Please update it from Google Play or the App Store.",
    push: {
      title: "A new CediWise update is ready",
      body: "Update CediWise from your app store to get the latest features and fixes.",
      deepLink: "",
    },
  },
  inactive: {
    label: "Not seen for a while",
    templateKey: "customer_checkin",
    filters: { inactiveDays: 30 },
    email: {
      subject: "It's been a while. Can we help?",
      html: `<p>We haven't seen you in CediWise for a while and wanted to check in.</p><p>If you'd like to pick up again, a good first step is to open the app, check that your pay is still right and add this week's spending.</p><p>If you no longer have the app, you can get it here:</p>${STORE_LINKS}<p>If you stopped because something didn't work or was missing, please reply and tell us. It helps us fix the right things.</p>`,
      ctaLabel: "Tell us what you think",
      ctaUrl: "https://cediwise.app/feedback",
    },
    sms: "Hi {{name}}, we haven't seen you in CediWise for a while. Open the app to check your budget, or tell us what we can do better: cediwise.app/feedback",
    push: {
      title: "Ready to pick up your budget?",
      body: "Open CediWise, check your pay and add this week's spending.",
      deepLink: "",
    },
  },
};

export const OUTREACH_KEYS = Object.keys(OUTREACH) as OutreachKey[];

export const isOutreachKey = (value: unknown): value is OutreachKey =>
  typeof value === "string" && Object.hasOwn(OUTREACH, value);

/** The group these filters describe, if it is one we have messages for. Any length of inactivity counts. */
export function outreachForFilters(filters: UsersListFilters): OutreachKey | null {
  const active = Object.entries(filters).filter(([, value]) => value !== undefined && value !== "all");
  if (active.length !== 1) return null;
  const [name, value] = active[0];
  return OUTREACH_KEYS.find((key) => {
    const [groupName, groupValue] = Object.entries(OUTREACH[key].filters)[0];
    return name === groupName && (name === "inactiveDays" || value === groupValue);
  }) ?? null;
}
