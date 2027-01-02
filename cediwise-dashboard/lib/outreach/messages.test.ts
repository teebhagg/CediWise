import { SMS_TEMPLATES, personalizeMessage } from "@/components/sms/sms-template-data";
import { normalizeAnnouncementMessage } from "@/lib/announcements/audience";
import { OUTREACH, OUTREACH_KEYS, outreachForFilters } from "./messages";

describe("group messages", () => {
  it.each(OUTREACH_KEYS)("%s can be sent on every channel", (key) => {
    const { email, sms, push, templateKey } = OUTREACH[key];
    // The database accepts only the template types the SMS list already has.
    expect(SMS_TEMPLATES).toHaveProperty(templateKey);
    expect(email.subject.length).toBeLessThanOrEqual(160);
    for (const [, url] of email.html.matchAll(/href="([^"]+)"/g)) expect(url).toMatch(/^https:\/\//);
    if (email.ctaUrl) expect(email.ctaUrl).toMatch(/^https:\/\//);
    // The design adds both of these.
    expect(email.html).not.toMatch(/Hi |regards/);
    // One SMS for a typical name, in characters that don't shrink the SMS limit.
    const text = personalizeMessage(sms, "Akosua Mensah");
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toMatch(/^[\x20-\x7E]+$/);
    // Replies to the CEDIWISE sender name don't reach us.
    expect(text).not.toMatch(/reply/i);
    expect(() => normalizeAnnouncementMessage(push)).not.toThrow();
  });

  it("recognises a group from the Users filters", () => {
    for (const key of OUTREACH_KEYS) expect(outreachForFilters(OUTREACH[key].filters)).toBe(key);
    expect(outreachForFilters({ inactiveDays: 90 })).toBe("inactive");
    expect(outreachForFilters({ profileStatus: "missing", search: undefined })).toBe("no_profile");
    expect(outreachForFilters({})).toBeNull();
    expect(outreachForFilters({ profileStatus: "complete" })).toBeNull();
    expect(outreachForFilters({ profileStatus: "missing", tier: "free" })).toBeNull();
  });
});
