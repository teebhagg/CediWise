import { GLOSSARY } from "@/constants/glossary";
import bundledLessons from "@/content/bundledLessons.json";
import { getCtaCopy, resolveCtaRoute } from "@/utils/literacyCtaRoutes";
import { getSourceUrl, resolveWebUrl } from "@/utils/literacyWebLinks";

const CLOSED = /egra\.ghana|ghanalegal|rcd\.gov|dpca\.gov|gea\.org|www\.moc|gdpc\.gov\.gh\/deposit|ssnit\.org\.gh\/self|gra\.gov\.gh\/registration|nicgh|nhia\.gov/;

describe("lesson web links", () => {
  it("corrects addresses that closed, however they are written", () => {
    expect(resolveWebUrl("https://www.nicgh.org/")).toBe("https://nic.gov.gh");
    expect(resolveWebUrl("https://gra.gov.gh/registration")).toBe("https://gra.gov.gh/domestic-tax/tax-registration/");
    expect(resolveCtaRoute("https://ssnit.org.gh/self-service")).toBe("https://portal.ssnit.org.gh");
  });

  it("opens the exact page when the source names one, and leaves other pages alone", () => {
    const bog = "https://www.bog.gov.gh";
    expect(getSourceUrl({ label: "Bank of Ghana T-bill auction, 11 December 2026", url: bog })).toContain("treasury-bill-rates");
    expect(getSourceUrl({ label: "Bank of Ghana Annual Report 2023", url: bog })).toBe(bog);
    expect(getSourceUrl({ label: "GRA", url: "https://gra.gov.gh/domestic-tax/tax-types/paye/" })).toBe("https://gra.gov.gh/domestic-tax/tax-types/paye/");
  });

  it("has no link for a source without an address, or one that is not a web page", () => {
    expect(getSourceUrl({ label: "World Bank Remittance Report 2024" })).toBeNull();
    expect(getSourceUrl({ label: "Ghana Enterprises Agency", url: "https://gea.gov.gh" })).toBeNull();
    expect(getSourceUrl({ label: "x", url: "javascript:alert(1)" })).toBeNull();
  });

  it("never opens a closed address from a bundled lesson or glossary term", () => {
    const sections = Object.values(bundledLessons).flatMap((lesson) => lesson.sections as { source?: { label: string; url?: string }; destination?: string }[]);
    const urls = [
      ...sections.map((s) => getSourceUrl(s.source)),
      ...sections.map((s) => (s.destination ? resolveCtaRoute(s.destination) : null)),
      ...GLOSSARY.map((term) => getSourceUrl(term.source)),
    ].filter((url): url is string => Boolean(url));
    expect(urls.length).toBeGreaterThan(80);
    expect(urls.filter((url) => CLOSED.test(url))).toEqual([]);
  });

  it("describes a button by the screen it really opens", () => {
    const button = { label: "Estimate your retirement needs", destination: "feature://retirement-calc", description: "Use the Retirement Calculator" };
    expect(resolveCtaRoute(button.destination)).toBe("/literacy/calculator/savings-goal-v1");
    expect(getCtaCopy(button).description).toBe("Work out what to put aside each month for a savings target.");
  });
});
