/** Ready-made answers for support replies. The admin can edit them before sending. */
export const SAVED_REPLIES = [
  {
    label: "Ask for details",
    html: "<p>Thanks for getting in touch. So we can look into this, please reply with:</p><ul><li>what you were doing when it happened</li><li>your phone model</li><li>a screenshot, if you have one</li></ul><p>Please don't send your PIN, password or card number.</p>",
  },
  {
    label: "Payment check",
    html: "<p>Thanks for letting us know about your payment. Please reply with the date, the amount and the last 4 digits of the number you paid from, so we can find it.</p><p>We will never ask for your PIN.</p>",
  },
  {
    label: "Looking into it",
    html: "<p>Thanks for your patience. We're looking into this now and will email you when we have an answer.</p>",
  },
  {
    label: "Fixed",
    html: "<p>This should now be fixed. Please update to the latest version of the app and try again.</p><p>If it still happens, reply to this email and we'll take another look.</p>",
  },
  {
    label: "Feature idea",
    html: "<p>Thank you for the suggestion. We've passed it on to the team. We can't promise a date, but ideas like yours help us decide what to build next.</p>",
  },
];
