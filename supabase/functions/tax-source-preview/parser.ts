const SSNIT_NOTICE_INDEX_URL = "https://www.ssnit.org.gh/category/public-notice/";

export function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&ndash;|&#8211;|&#x2013;/gi, "–")
    .replace(/&mdash;|&#8212;|&#x2014;/gi, "—")
    .replace(/&rsquo;|&#8217;|&#x2019;/gi, "’")
    .replace(/&lsquo;|&#8216;|&#x2018;/gi, "‘")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#8373;|&#x20b5;/gi, "₵")
    .replace(/&eacute;/gi, "é")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function htmlText(value: string): string {
  return decodeHtml(value.replace(/<script\b[\s\S]*?<\/script\s*>/gi, " ").replace(/<style\b[\s\S]*?<\/style\s*>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function parseMoney(value: string): number {
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!match) throw new Error(`Could not parse a numeric value from official source text: ${value}`);
  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) throw new Error("Official source contained a non-finite number.");
  return amount;
}

function parseOfficialMoneyCell(value: string): number {
  const normalized = value.replace(/,/g, "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error("GRA PAYE schedule contained an invalid numeric cell.");
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) throw new Error("GRA PAYE schedule contained a non-finite number.");
  return amount;
}

function parseEffectiveDate(monthName: string, dayText: string, yearText: string): string {
  const month = new Date(`${monthName} 1, ${yearText} UTC`).getUTCMonth() + 1;
  const year = Number(yearText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (!Number.isInteger(year) || !Number.isInteger(day) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error("Official source contained an invalid effective date.");
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseGRAResidentMonthlyPaye(html: string): {
  year: number;
  effectiveFrom: string;
  brackets: Array<{ band_width: number | null; rate: number }>;
} {
  const lower = html.toLowerCase();
  const monthlyStart = lower.indexOf("monthly income tax bands");
  const annualStart = lower.indexOf("annual income tax bands", monthlyStart + 1);
  if (monthlyStart < 0 || annualStart < 0) throw new Error("GRA monthly PAYE schedule was not found.");
  const section = html.slice(monthlyStart, annualStart);
  const yearMatch = htmlText(section).match(/Year of Assessment\s*(\d{4})/i);
  if (!yearMatch) throw new Error("GRA PAYE assessment year was not found.");
  const tables = [...section.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)];
  const rows = tables.flatMap((table) => [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map((row) =>
    [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map((cell) => htmlText(cell[1]))
  ));
  const scheduleRows = rows.filter((row) => row.length >= 3 && /^(first|next|exceeding)$/i.test(row[0]));
  if (scheduleRows.length !== 7 || !/^first$/i.test(scheduleRows[0][0]) || !/^exceeding$/i.test(scheduleRows[6][0])) {
    throw new Error("GRA monthly PAYE table changed shape; no rules were imported.");
  }
  if (scheduleRows.some((row, index) => row.length !== 3 ||
    (index > 0 && index < 6 && !/^next$/i.test(row[0])))) {
    throw new Error("GRA monthly PAYE table changed shape; no rules were imported.");
  }

  const widths = scheduleRows.slice(0, -1).map((row) => parseOfficialMoneyCell(row[1]));
  const printedTopThreshold = parseOfficialMoneyCell(scheduleRows[6][1]);
  const brackets = scheduleRows.map((row, index) => {
    const rateText = row[2].replace(/\s+/g, "").trim();
    if (index === 0 && !/^(?:[–—-]|0(?:\.00)?)$/.test(rateText)) {
      throw new Error("GRA first PAYE rate cell must explicitly be zero.");
    }
    if (index > 0 && !/^\d+(?:\.\d{1,2})?$/.test(rateText)) {
      throw new Error("GRA PAYE schedule contained an invalid rate cell.");
    }
    return {
      band_width: index === scheduleRows.length - 1 ? null : widths[index],
      rate: index === 0 ? 0 : Number(rateText) / 100,
    };
  });
  const widthTotalCents = widths.reduce((sum, width) => sum + Math.round(width * 100), 0);
  if (widthTotalCents !== Math.round(printedTopThreshold * 100) ||
    widths.some((width) => !Number.isFinite(width) || width <= 0) ||
    brackets.some((band, index) => !Number.isFinite(band.rate) || band.rate < 0 || band.rate > 1 || (index > 0 && band.rate < brackets[index - 1].rate)) ||
    brackets.at(-1)?.band_width !== null) {
    throw new Error("GRA monthly PAYE schedule failed validation.");
  }

  const pageText = htmlText(html);
  const effectiveMatch = pageText.match(/These rates took effect\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i);
  if (!effectiveMatch) throw new Error("GRA PAYE effective date was not found.");
  const year = Number(yearMatch[1]);
  const effectiveFrom = parseEffectiveDate(effectiveMatch[1], effectiveMatch[2], effectiveMatch[3]);
  if (Number(effectiveFrom.slice(0, 4)) !== year) throw new Error("GRA PAYE effective date does not match its assessment year.");
  return { year, effectiveFrom, brackets };
}

export function parseSSNITContributionRates(html: string): { employeeRate: number; employerRate: number; nhifTransferRate: number; employerTier2Rate: number } {
  const text = htmlText(html);
  const worker = text.match(/Worker\s*[–-]\s*(\d+(?:\.\d+)?)\s*%/i);
  const employer = text.match(/Employer\s*[–-]\s*(\d+(?:\.\d+)?)\s*%/i);
  const nhif = text.match(/(\d+(?:\.\d+)?)\s*%\s+is sent to the NHIA/i);
  const tier2 = text.match(/residual\s+(\d+(?:\.\d+)?)\s*%\s+is sent to the (?:mandatory\s+)?Second Tier/i);
  if (!worker || !employer || !nhif || !tier2) throw new Error("SSNIT contribution rates and allocation were not found.");
  const employeeRate = Number(worker[1]) / 100;
  const employerRate = Number(employer[1]) / 100;
  const nhifTransferRate = Number(nhif[1]) / 100;
  const employerTier2Rate = Number(tier2[1]) / 100;
  if ([employeeRate, employerRate, nhifTransferRate, employerTier2Rate].some((rate) => rate <= 0 || rate >= 1)) {
    throw new Error("SSNIT contribution rates failed validation.");
  }
  return { employeeRate, employerRate, nhifTransferRate, employerTier2Rate };
}

export function parseSSNITInsurableNotice(text: string): {
  year: number;
  effectiveFrom: string;
  minimumEarnings: number;
  maximumEarnings: number;
  minimumContribution: number;
  maximumContribution: number;
} {
  const normalized = text.replace(/\s+/g, " ");
  const yearMatch = normalized.match(/Maximum and Minimum Insurable Earnings for\s+(\d{4})/i);
  const maxMatch = normalized.match(/maximum insurable earning for\s+(\d{4})(?:\s+has been increased)?\s+from\s+GHS\s+[\d,.]+\s+to\s+GHS\s+([\d,.]+)/i);
  const minMatch = normalized.match(/minimum insurable earning for\s+(\d{4})\s+has also been increased from\s+GHS\s+[\d,.]+\s+to\s+GHS\s+([\d,.]+)/i);
  const contributions = normalized.match(/from\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4}),?\s*the maximum and minimum contributions payable to SSNIT will be\s+GHS\s+([\d,.]+)\s+and\s+GHS\s+([\d,.]+)/i);
  if (!yearMatch || !maxMatch || !minMatch || !contributions || yearMatch[1] !== maxMatch[1] || yearMatch[1] !== minMatch[1] || yearMatch[1] !== contributions[3]) {
    throw new Error("SSNIT minimum/maximum earnings notice could not be parsed completely.");
  }
  const result = {
    year: Number(yearMatch[1]),
    effectiveFrom: parseEffectiveDate(contributions[2], contributions[1], contributions[3]),
    minimumEarnings: parseMoney(minMatch[2]),
    maximumEarnings: parseMoney(maxMatch[2]),
    maximumContribution: parseMoney(contributions[4]),
    minimumContribution: parseMoney(contributions[5]),
  };
  if (result.minimumEarnings <= 0 || result.maximumEarnings <= result.minimumEarnings || result.minimumContribution <= 0 || result.maximumContribution <= result.minimumContribution) {
    throw new Error("SSNIT minimum/maximum notice failed validation.");
  }
  return result;
}

export function parseLatestSSNITNoticeArticle(html: string): string {
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)];
  const matches = links.flatMap((match) => {
    const href = decodeHtml(match[1]);
    const label = htmlText(match[2]);
    const url = new URL(href, SSNIT_NOTICE_INDEX_URL);
    return /(?:maximum|minimum).*insurable earning/i.test(label) && /^(?:www\.)?ssnit\.org\.gh$/i.test(url.hostname)
      ? [url.toString()]
      : [];
  });
  if (matches.length === 0) throw new Error("SSNIT public notices contain no recognized insurable-earnings notice.");
  // WordPress orders the category cards newest first; include prior annual notices only as fallback.
  return matches[0];
}

