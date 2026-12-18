import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { ScrapedTaxSourcePreview, TaxSourceEvidence } from "../_shared/tax-source-types.ts";
import { decodeHtml, parseGRAResidentMonthlyPaye, parseLatestSSNITNoticeArticle, parseSSNITContributionRates, parseSSNITInsurableNotice } from "./parser.ts";

const GRA_PAYE_URL = "https://gra.gov.gh/domestic-tax/tax-types/paye/";
const SSNIT_FAQ_URL = "https://www.ssnit.org.gh/faqs/";
const ALLOWED_HOSTS = new Set(["gra.gov.gh", "www.ssnit.org.gh", "ssnit.org.gh"]);
const MAX_HTML_BYTES = 2_000_000;
const MAX_PDF_BYTES = 8_000_000;
const MAX_REDIRECTS = 3;

type SourceResponse = { url: string; body: Uint8Array; sha256: string; retrievedAt: string };

function ensureAllowedHttpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.username || url.password || url.port) {
    throw new Error("Tax source URL is outside the authorized GRA/SSNIT allowlist.");
  }
  return url;
}

async function readBoundedBody(response: Response, limit: number): Promise<Uint8Array> {
  const lengthHeader = Number(response.headers.get("content-length"));
  if (Number.isFinite(lengthHeader) && lengthHeader > limit) {
    throw new Error("Authorized tax source exceeded the download size limit.");
  }
  if (!response.body) throw new Error("Authorized tax source returned an empty response.");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("Authorized tax source exceeded the download size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function fetchAuthorizedSource(
  urlText: string,
  contentType: "html" | "pdf",
): Promise<SourceResponse> {
  let url = ensureAllowedHttpsUrl(urlText);
  const abort = AbortSignal.timeout(12_000);
  let response: Response | undefined;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    response = await fetch(url, { cache: "no-store", redirect: "manual", signal: abort });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    if (redirects === MAX_REDIRECTS) throw new Error("Authorized tax source redirected too many times.");
    const location = response.headers.get("location");
    if (!location) throw new Error("Authorized tax source returned an invalid redirect.");
    url = ensureAllowedHttpsUrl(new URL(location, url).toString());
  }

  if (!response?.ok) throw new Error(`Authorized tax source returned HTTP ${response?.status ?? "unknown"}.`);
  const type = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType === "html" && !type.includes("text/html")) {
    throw new Error("Authorized tax source did not return HTML.");
  }
  if (contentType === "pdf" && !type.includes("application/pdf")) {
    throw new Error("SSNIT notice link did not return a PDF.");
  }
  const body = await readBoundedBody(response, contentType === "pdf" ? MAX_PDF_BYTES : MAX_HTML_BYTES);
  const digest = await crypto.subtle.digest("SHA-256", body);
  return {
    url: ensureAllowedHttpsUrl(response.url || url.toString()).toString(),
    body,
    sha256: Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
    retrievedAt: new Date().toISOString(),
  };
}

function pdfLinkFromArticle(html: string, articleUrl: string): string {
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"']+\.pdf(?:[?#][^"']*)?)["'][^>]*>/gi)];
  const link = links.find((candidate) => /min|max|insur/i.test(decodeHtml(candidate[1])));
  const selected = link ?? links[0];
  if (!selected) throw new Error("SSNIT notice article did not link to a PDF.");
  return ensureAllowedHttpsUrl(new URL(decodeHtml(selected[1]), articleUrl).toString()).toString();
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({ data: bytes, useSystemFonts: false });
  try {
    const document = await loadingTask.promise;
    if (document.numPages < 1 || document.numPages > 5) throw new Error("SSNIT notice PDF has an unexpected page count.");
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.flatMap((item) => "str" in item ? [item.str] : []).join(" "));
      page.cleanup();
    }
    return pages.join(" ").replace(/\s+/g, " ");
  } finally {
    await loadingTask.destroy();
  }
}

function evidence(sourceName: TaxSourceEvidence["source_name"], response: SourceResponse, effectiveFrom: string, extractedFields: string[]): TaxSourceEvidence {
  return { source_name: sourceName, source_url: response.url, retrieved_at: response.retrievedAt, content_sha256: response.sha256, effective_from: effectiveFrom, extracted_fields: extractedFields };
}

export async function scrapeAuthorizedTaxSources(): Promise<ScrapedTaxSourcePreview> {
  const graResponse = await fetchAuthorizedSource(GRA_PAYE_URL, "html");
  const graHtml = new TextDecoder().decode(graResponse.body);
  const gra = parseGRAResidentMonthlyPaye(graHtml);

  const faqResponse = await fetchAuthorizedSource(SSNIT_FAQ_URL, "html");
  const rates = parseSSNITContributionRates(new TextDecoder().decode(faqResponse.body));
  const noticeIndexResponse = await fetchAuthorizedSource(SSNIT_NOTICE_INDEX_URL, "html");
  const noticeIndexHtml = new TextDecoder().decode(noticeIndexResponse.body);
  const articleUrl = ensureAllowedHttpsUrl(parseLatestSSNITNoticeArticle(noticeIndexHtml)).toString();
  const articleResponse = await fetchAuthorizedSource(articleUrl, "html");
  const pdfUrl = pdfLinkFromArticle(new TextDecoder().decode(articleResponse.body), articleResponse.url);
  const pdfResponse = await fetchAuthorizedSource(pdfUrl, "pdf");
  const notice = parseSSNITInsurableNotice(await extractPdfText(pdfResponse.body));

  if (notice.year !== gra.year) throw new Error("GRA and SSNIT sources report different tax years; no mixed-year preview was created.");
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = Number(today.slice(0, 4));
  if (gra.year < currentYear) throw new Error("Official sources do not include a current-year rule schedule.");
  if (gra.effectiveFrom > today || notice.effectiveFrom > today) {
    throw new Error("Official sources contain future-effective rules; the preview was not applied to current rules.");
  }
  const effectiveFrom = gra.effectiveFrom > notice.effectiveFrom ? gra.effectiveFrom : notice.effectiveFrom;
  const sourceEvidence = [
    evidence("GRA PAYE", graResponse, gra.effectiveFrom, [
      `assessment year: ${gra.year}`,
      `resident monthly PAYE brackets (GHS width @ rate): ${gra.brackets.map((band) => `${band.band_width ?? "remainder"} @ ${band.rate}`).join(", ")}`,
    ]),
    evidence("SSNIT contribution guidance", faqResponse, notice.effectiveFrom, [
      `employee contribution rate: ${rates.employeeRate}`,
      `employer contribution rate: ${rates.employerRate}`,
      `NHIF allocation rate: ${rates.nhifTransferRate}`,
      `second-tier allocation rate: ${rates.employerTier2Rate}`,
    ]),
    evidence("SSNIT public notice", noticeIndexResponse, notice.effectiveFrom, [`latest notice article: ${articleUrl}`]),
    evidence("SSNIT notice PDF", pdfResponse, notice.effectiveFrom, [
      `minimum insurable earnings (GHS): ${notice.minimumEarnings}`,
      `maximum insurable earnings (GHS): ${notice.maximumEarnings}`,
      `minimum contribution (GHS): ${notice.minimumContribution}`,
      `maximum contribution (GHS): ${notice.maximumContribution}`,
    ]),
  ];

  return {
    country: "ghana",
    currency: "GHS",
    year: gra.year,
    bracket_period: "monthly",
    employee_ssnit_rate: rates.employeeRate,
    employer_ssnit_rate: rates.employerRate,
    nhif_transfer_rate: rates.nhifTransferRate,
    employer_tier2_rate: rates.employerTier2Rate,
    ssnit_monthly_cap: notice.maximumEarnings,
    ssnit_minimum_insurable_earnings: notice.minimumEarnings,
    ssnit_maximum_contribution: notice.maximumContribution,
    ssnit_minimum_contribution: notice.minimumContribution,
    paye_brackets: gra.brackets,
    effective_from: effectiveFrom,
    rule_version: `GRA-${gra.year}-${gra.effectiveFrom}+SSNIT-${notice.year}`,
    source_url: graResponse.url,
    source_evidence: sourceEvidence,
  };
}
