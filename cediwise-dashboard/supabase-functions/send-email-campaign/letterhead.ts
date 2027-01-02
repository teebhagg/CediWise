/**
 * The CediWise letterhead. The sender and the dashboard's preview both use this file,
 * so what an admin previews is what the customer receives. Keep it free of imports.
 */
export const DEFAULT_SENDER_NAME = "Joshua Ansah @ CediWise";
export const DEFAULT_LOGO_URL = "https://cediwise.app/cediwise-smooth-light-logo.png";

export type Letter = {
  subject: string;
  /** Already sanitized HTML: p, br, strong, em, u, h2, h3, ul, ol, li, blockquote and a[href]. */
  bodyHtml: string;
  bodyText: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  recipientName?: string | null;
  senderName: string;
  logoUrl: string;
  /** Printed as the letter's date. Must be the same on every retry, or Resend rejects the retry. */
  date: string;
  unsubscribeUrl?: string | null;
};

const INK = "#26332D";
const STRONG = "#10251C";
const MUTED = "#5B6B63";
const BRAND = "#0B3B2E";
const LINK = "#0B6B4A";
const LINE = "#DCE5E0";
const FONT = "font-family:Figtree,'Segoe UI',Helvetica,Arial,sans-serif;";

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function letterDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Africa/Accra", day: "numeric", month: "long", year: "numeric",
  });
}

/** Many mail apps ignore style sheets, so every element carries its own style. */
function styleBody(html: string) {
  const styles: Record<string, string> = {
    p: `margin:0 0 16px;color:${INK};font-size:16px;line-height:1.65;`,
    ul: `margin:0 0 16px;padding-left:22px;color:${INK};`,
    ol: `margin:0 0 16px;padding-left:22px;color:${INK};`,
    li: `margin:0 0 8px;color:${INK};font-size:16px;line-height:1.6;`,
    h2: `margin:24px 0 10px;color:${STRONG};font-size:19px;line-height:1.35;font-weight:700;`,
    h3: `margin:20px 0 8px;color:${STRONG};font-size:17px;line-height:1.4;font-weight:700;`,
    strong: `color:${STRONG};font-weight:700;`,
    blockquote: `margin:0 0 16px;padding:12px 16px;background:#F1F6F3;border-radius:8px;color:${INK};`,
    a: `color:${LINK};text-decoration:underline;`,
  };
  return html
    .replace(/<(p|ul|ol|li|h2|h3|strong|blockquote|a)(?=[\s>])/g, (_match, tag: string) => `<${tag} style="${styles[tag]}"`)
    // The editor wraps list text in paragraphs, which would double the spacing.
    .replace(/(<li [^>]*>)<p [^>]*>([\s\S]*?)<\/p>/g, "$1$2");
}

export function renderLetter(letter: Letter) {
  const name = letter.recipientName?.trim() || "there";
  const ctaLabel = letter.ctaLabel || "Open CediWise";
  const preheader = letter.bodyText.replace(/\s+/g, " ").trim().slice(0, 110);
  const why = letter.unsubscribeUrl
    ? `You are receiving the CediWise Money Brief because you subscribed. <a href="${escapeHtml(letter.unsubscribeUrl)}" style="color:${LINK};">Unsubscribe</a>.`
    : "You are receiving this email because you have a CediWise account or contacted us. If it wasn't meant for you, please ignore it.";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(letter.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#EDF2EF;${FONT}-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDF2EF;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#FFFFFF;border:1px solid ${LINE};border-radius:12px;overflow:hidden;">
            <tr>
              <td bgcolor="${BRAND}" style="padding:22px 28px;background:${BRAND};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td width="52" valign="middle"><img src="${escapeHtml(letter.logoUrl)}" alt="" width="40" height="40" style="display:block;border:0;border-radius:8px;" /></td>
                    <td valign="middle" style="${FONT}">
                      <div style="color:#FFFFFF;font-size:20px;line-height:1.2;font-weight:700;">CediWise</div>
                      <div style="color:#BFDCCF;font-size:13px;line-height:1.4;">Smart money decisions for Ghana</div>
                    </td>
                    <td align="right" valign="middle" style="${FONT}"><a href="https://cediwise.app" style="color:#FFFFFF;font-size:13px;text-decoration:none;">cediwise.app</a></td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 28px 8px;${FONT}">
                <p style="margin:0 0 20px;color:${MUTED};font-size:14px;line-height:1.5;">${escapeHtml(letterDate(letter.date))}</p>
                <h1 style="margin:0 0 20px;color:${STRONG};font-size:24px;line-height:1.3;font-weight:700;">${escapeHtml(letter.subject)}</h1>
                <p style="margin:0 0 16px;color:${INK};font-size:16px;line-height:1.65;">Hi ${escapeHtml(name)},</p>
                ${styleBody(letter.bodyHtml)}
                ${letter.ctaUrl ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td bgcolor="${LINK}" style="background:${LINK};border-radius:8px;"><a href="${escapeHtml(letter.ctaUrl)}" style="display:inline-block;padding:13px 22px;color:#FFFFFF;font-size:16px;font-weight:700;text-decoration:none;">${escapeHtml(ctaLabel)}</a></td></tr></table>` : ""}
                <p style="margin:8px 0 24px;color:${INK};font-size:16px;line-height:1.65;">Best regards,<br /><strong style="color:${STRONG};">${escapeHtml(letter.senderName)}</strong></p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 22px;border-top:1px solid ${LINE};background:#F7FAF8;${FONT}">
                <p style="margin:0;color:${MUTED};font-size:13px;line-height:1.6;">${why}</p>
                <p style="margin:8px 0 0;color:${MUTED};font-size:13px;line-height:1.6;"><a href="https://cediwise.app" style="color:${LINK};">cediwise.app</a> &nbsp;|&nbsp; <a href="https://cediwise.app/contact" style="color:${LINK};">Contact us</a> &nbsp;|&nbsp; <a href="https://cediwise.app/privacy" style="color:${LINK};">Privacy</a></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "CediWise",
    letterDate(letter.date),
    `Hi ${name},`,
    letter.bodyText.trim(),
    letter.ctaUrl ? `${ctaLabel}: ${letter.ctaUrl}` : "",
    `Best regards,\n${letter.senderName}`,
    letter.unsubscribeUrl
      ? `You are receiving the CediWise Money Brief because you subscribed. Unsubscribe: ${letter.unsubscribeUrl}`
      : "You are receiving this email because you have a CediWise account or contacted us. If it wasn't meant for you, please ignore it.",
  ].filter(Boolean).join("\n\n");

  return { subject: letter.subject, html, text };
}
