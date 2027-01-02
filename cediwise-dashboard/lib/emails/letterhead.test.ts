import { renderLetter, type Letter } from "@/supabase-functions/send-email-campaign/letterhead";

const letter: Letter = {
  subject: "Your trial <ended>",
  bodyHtml: '<p>Hello</p><ul><li><p>One</p></li></ul><p><a href="https://cediwise.app/pricing">Plans</a></p>',
  bodyText: "Hello\nOne\nPlans",
  recipientName: "Ama <b>",
  senderName: "CediWise team",
  logoUrl: "https://cediwise.app/logo.png",
  date: "2027-01-01T23:30:00.000Z",
};

describe("letterhead", () => {
  it("shows the brand, date, name and sign-off, and escapes them", () => {
    const { html, text } = renderLetter(letter);
    expect(html).toContain("Smart money decisions for Ghana");
    expect(html).toContain("1 January 2027");
    expect(html).toContain("Hi Ama &lt;b&gt;,");
    expect(html).toContain("Your trial &lt;ended&gt;");
    expect(html).toContain("CediWise team");
    expect(html).not.toContain("<b>");
    expect(text).toContain("Hi Ama <b>,");
  });

  it("styles links and lists without changing where links go", () => {
    const { html } = renderLetter(letter);
    expect(html).toMatch(/<a style="[^"]+" href="https:\/\/cediwise\.app\/pricing">Plans<\/a>/);
    expect(html).toMatch(/<li style="[^"]+">One<\/li>/);
  });

  it("is identical on a retry, adds a button only with a link, and greets someone with no name", () => {
    expect(renderLetter(letter)).toEqual(renderLetter(letter));
    expect(renderLetter(letter).html).not.toContain("See plans");
    expect(renderLetter({ ...letter, ctaLabel: "See plans", ctaUrl: "https://cediwise.app/pricing" }).html).toContain("See plans");
    expect(renderLetter({ ...letter, recipientName: null }).html).toContain("Hi there,");
  });

  it("offers newsletter readers a way out", () => {
    expect(renderLetter(letter).html).not.toContain("Unsubscribe");
    const issue = renderLetter({ ...letter, unsubscribeUrl: "https://cediwise.app/u?token=1" });
    expect(issue.html).toContain('href="https://cediwise.app/u?token=1"');
    expect(issue.text).toContain("Unsubscribe: https://cediwise.app/u?token=1");
  });
});
