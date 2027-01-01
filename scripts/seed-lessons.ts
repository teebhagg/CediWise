/**
 * seed-lessons.ts
 *
 * Idempotent seed script — upserts all FLM lesson rows into the Supabase
 * `public.lessons` table. Safe to run multiple times; existing rows are
 * updated, new rows are inserted.
 *
 * Prerequisites:
 *   npm install -g tsx          # or: npx tsx scripts/seed-lessons.ts
 *   Create scripts/.env (see below) — never commit this file!
 *
 * scripts/.env:
 *   SUPABASE_URL=https://your-project.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIs...
 *
 * Run:
 *   npx tsx scripts/seed-lessons.ts
 *   # or add to cediwise-mobile-app/package.json:
 *   #   "seed:lessons": "tsx ../scripts/seed-lessons.ts"
 */

import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";

// ─── Load .env ────────────────────────────────────────────────────────────────

function loadEnv(envPath: string): Record<string, string> {
  if (!fs.existsSync(envPath)) return {};
  const raw = fs.readFileSync(envPath, "utf-8");
  const env: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    env[key] = value;
  }
  return env;
}

const envFile = path.join(__dirname, ".env");
const envVars = loadEnv(envFile);

const SUPABASE_URL = envVars.SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  envVars.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "\n❌  Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n" +
      "    Create scripts/.env with both values, or set them as environment variables.\n"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// ─── All 34 canonical lesson definitions ──────────────────────────────────────

type LessonRow = {
  id: string;
  title: string;
  module: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  duration_minutes: number;
  languages: string[];
  tags: string[];
  content_url: string | null;
  calculator_id: string | null;
  sources: Array<{ organization: string; snapshot_id?: string; url?: string }>;
  verified_by: { name: string; credential: string } | null;
  version: string;
  last_updated: string;
};

const LESSONS: LessonRow[] = [
  // ══════════════════════════════════════════════════════════════════════════
  // MOD-01: Understanding Your Money (5 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod01-budgeting-01",
    title: "Build Your First Monthly Budget",
    module: "MOD-01",
    difficulty: "beginner",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["budget", "saving", "planning", "foundational"],
    content_url: "/content/mod01/budgeting-01.json",
    calculator_id: "budget-builder-v1",
    sources: [
      {
        organization: "Bank of Ghana Financial Literacy Programme",
        url: "https://www.bog.gov.gh",
      },
    ],
    verified_by: null,
    version: "1.1.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod01-budgeting-02",
    title: "The 50/30/20 Rule Explained",
    module: "MOD-01",
    difficulty: "beginner",
    duration_minutes: 10,
    languages: ["en"],
    tags: ["budget", "needs", "wants", "savings", "50-30-20"],
    content_url: "/content/mod01/budgeting-02.json",
    calculator_id: null,
    sources: [
      {
        organization: "Bank of Ghana Financial Literacy Programme",
        url: "https://www.bog.gov.gh",
      },
    ],
    verified_by: null,
    version: "1.1.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod01-budgeting-03",
    title: "Tracking Your Spending",
    module: "MOD-01",
    difficulty: "beginner",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["budget", "tracking", "expenses", "habits"],
    content_url: "/content/mod01/budgeting-03.json",
    calculator_id: null,
    sources: [
      {
        organization: "Bank of Ghana Financial Literacy Programme",
        url: "https://www.bog.gov.gh",
      },
    ],
    verified_by: null,
    version: "1.1.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod01-savings-01",
    title: "Saving: From Susu to Savings Accounts",
    module: "MOD-01",
    difficulty: "beginner",
    duration_minutes: 10,
    languages: ["en"],
    tags: ["savings", "susu", "rosca", "bank", "informal"],
    content_url: "/content/mod01/savings-01.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod01-savings-02",
    title: "Emergency Funds & Financial Resilience",
    module: "MOD-01",
    difficulty: "beginner",
    duration_minutes: 10,
    languages: ["en"],
    tags: ["emergency fund", "safety net", "3-6 months", "resilience"],
    content_url: "/content/mod01/savings-02.json",
    calculator_id: "savings-goal-v1",
    sources: [
      {
        organization: "Bank of Ghana Financial Stability Report",
        url: "https://www.bog.gov.gh",
      },
    ],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-02: Tax & Pension (5 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod02-tax-01",
    title: "The Ghana Revenue Authority and You",
    module: "MOD-02",
    difficulty: "intermediate",
    duration_minutes: 8,
    languages: ["en"],
    tags: ["gra", "tax", "tin", "registration"],
    content_url: "/content/mod02/tax-01.json",
    calculator_id: null,
    sources: [{ organization: "Ghana Revenue Authority", url: "https://www.gra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod02-tax-02",
    title: "PAYE Deep Dive — 2026 Tax Bands",
    module: "MOD-02",
    difficulty: "intermediate",
    duration_minutes: 18,
    languages: ["en"],
    tags: ["paye", "income tax", "tax bands", "gra"],
    content_url: "/content/mod02/tax-02.json",
    calculator_id: "paye-ssnit-v1",
    sources: [{ organization: "GRA — PAYE Guidelines", url: "https://www.gra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod02-tax-03",
    title: "SSNIT: Your Pension Foundation",
    module: "MOD-02",
    difficulty: "intermediate",
    duration_minutes: 18,
    languages: ["en"],
    tags: ["ssnit", "pension", "tier 1", "retirement"],
    content_url: "/content/mod02/tax-03.json",
    calculator_id: null,
    sources: [{ organization: "SSNIT Ghana", url: "https://www.ssnit.org.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod02-tax-04",
    title: "Tax Reliefs You Can Claim",
    module: "MOD-02",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["tax relief", "deductions", "gra"],
    content_url: "/content/mod02/tax-04.json",
    calculator_id: null,
    sources: [{ organization: "GRA", url: "https://www.gra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod02-tax-05",
    title: "VAT for SME Owners",
    module: "MOD-02",
    difficulty: "intermediate",
    duration_minutes: 16,
    languages: ["en"],
    tags: ["vat", "sme", "business", "gra"],
    content_url: "/content/mod02/tax-05.json",
    calculator_id: null,
    sources: [{ organization: "GRA — VAT", url: "https://www.gra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-03: Investing (6 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod03-invest-01",
    title: "The Risk-Return Spectrum",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["risk", "return", "investment", "diversification"],
    content_url: "/content/mod03/invest-01.json",
    calculator_id: null,
    sources: [{ organization: "SEC Ghana", url: "https://sec.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod03-invest-02",
    title: "Treasury Bills (T-Bills)",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["t-bill", "treasury", "government", "investment"],
    content_url: "/content/mod03/invest-02.json",
    calculator_id: "tbill-simulator-v1",
    sources: [{ organization: "Bank of Ghana — Treasury Markets", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod03-invest-03",
    title: "Government Bonds",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["bonds", "government", "fixed income"],
    content_url: "/content/mod03/invest-03.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod03-invest-04",
    title: "Mutual Funds & Collective Investment Schemes",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["mutual fund", "cis", "investment", "sec"],
    content_url: "/content/mod03/invest-04.json",
    calculator_id: null,
    sources: [{ organization: "SEC Ghana", url: "https://sec.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod03-invest-05",
    title: "Ghana Stock Exchange Basics",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 18,
    languages: ["en"],
    tags: ["gse", "stocks", "shares", "equity"],
    content_url: "/content/mod03/invest-05.json",
    calculator_id: null,
    sources: [{ organization: "Ghana Stock Exchange", url: "https://www.gse.com.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod03-invest-06",
    title: "Insurance in Ghana",
    module: "MOD-03",
    difficulty: "intermediate",
    duration_minutes: 13,
    languages: ["en"],
    tags: ["insurance", "nic", "protection"],
    content_url: "/content/mod03/invest-06.json",
    calculator_id: null,
    sources: [{ organization: "National Insurance Commission", url: "https://nic.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-04: Mobile Money & Digital Finance (4 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod04-mobile-01",
    title: "Mobile Money: Ghana's Financial Revolution",
    module: "MOD-04",
    difficulty: "beginner",
    duration_minutes: 10,
    languages: ["en"],
    tags: ["mobile money", "momo", "mtn", "vodafone", "digital"],
    content_url: "/content/mod04/mobile-01.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana Payment Systems", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod04-mobile-02",
    title: "Mobile Money Safety & Fraud Prevention",
    module: "MOD-04",
    difficulty: "beginner",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["mobile money", "security", "fraud", "pin", "otp"],
    content_url: "/content/mod04/mobile-02.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod04-mobile-03",
    title: "Mobile Money Savings vs. Bank Savings",
    module: "MOD-04",
    difficulty: "beginner",
    duration_minutes: 11,
    languages: ["en"],
    tags: ["mobile money", "savings", "bank", "comparison"],
    content_url: "/content/mod04/mobile-03.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod04-mobile-04",
    title: "Digital Credit & Borrowing Wisely",
    module: "MOD-04",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["digital credit", "loans", "mobile money", "borrowing"],
    content_url: "/content/mod04/mobile-04.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-05: SME Finance (6 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod05-sme-01",
    title: "Separating Personal and Business Finances",
    module: "MOD-05",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["sme", "business", "finances", "separation"],
    content_url: "/content/mod05/sme-01.json",
    calculator_id: null,
    sources: [{ organization: "GEA Ghana", url: "https://gea.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod05-sme-02",
    title: "Cash Flow Management for Ghanaian SMEs",
    module: "MOD-05",
    difficulty: "intermediate",
    duration_minutes: 20,
    languages: ["en"],
    tags: ["cash flow", "sme", "management", "business"],
    content_url: "/content/mod05/sme-02.json",
    calculator_id: "cash-flow-tool-v1",
    sources: [{ organization: "GEA Ghana", url: "https://gea.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod05-sme-03",
    title: "Pricing for Profit",
    module: "MOD-05",
    difficulty: "intermediate",
    duration_minutes: 18,
    languages: ["en"],
    tags: ["pricing", "profit", "sme", "business"],
    content_url: "/content/mod05/sme-03.json",
    calculator_id: null,
    sources: [{ organization: "GEA Ghana", url: "https://gea.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod05-sme-04",
    title: "Business Credit and Financing",
    module: "MOD-05",
    difficulty: "advanced",
    duration_minutes: 20,
    languages: ["en"],
    tags: ["business credit", "financing", "loans", "sme"],
    content_url: "/content/mod05/sme-04.json",
    calculator_id: "loan-amortization-v1",
    sources: [{ organization: "Bank of Ghana", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod05-sme-05",
    title: "Tax Compliance for SMEs",
    module: "MOD-05",
    difficulty: "intermediate",
    duration_minutes: 20,
    languages: ["en"],
    tags: ["tax", "sme", "gra", "compliance"],
    content_url: "/content/mod05/sme-05.json",
    calculator_id: null,
    sources: [{ organization: "GRA", url: "https://www.gra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod05-sme-06",
    title: "Business Insurance and Risk Management",
    module: "MOD-05",
    difficulty: "advanced",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["insurance", "business", "risk", "nic"],
    content_url: "/content/mod05/sme-06.json",
    calculator_id: null,
    sources: [{ organization: "NIC Ghana", url: "https://nic.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-06: Retirement Planning (5 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod06-retirement-01",
    title: "Why Start Retirement Planning Now",
    module: "MOD-06",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["retirement", "planning", "pension", "future"],
    content_url: "/content/mod06/retirement-01.json",
    calculator_id: null,
    sources: [{ organization: "NPRA Ghana", url: "https://www.npra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod06-retirement-02",
    title: "Maximising Your SSNIT Tier 1 & 2",
    module: "MOD-06",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["ssnit", "tier 1", "tier 2", "pension", "npra"],
    content_url: "/content/mod06/retirement-02.json",
    calculator_id: null,
    sources: [{ organization: "SSNIT / NPRA", url: "https://www.ssnit.org.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod06-retirement-03",
    title: "Tier 3 Voluntary Pension",
    module: "MOD-06",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["tier 3", "voluntary", "pension", "npra", "tax relief"],
    content_url: "/content/mod06/retirement-03.json",
    calculator_id: null,
    sources: [{ organization: "NPRA Ghana", url: "https://www.npra.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod06-retirement-04",
    title: "Non-Pension Retirement Assets",
    module: "MOD-06",
    difficulty: "advanced",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["retirement", "t-bills", "property", "investments"],
    content_url: "/content/mod06/retirement-04.json",
    calculator_id: null,
    sources: [{ organization: "SEC Ghana", url: "https://sec.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod06-retirement-05",
    title: "Succession Planning & Wills",
    module: "MOD-06",
    difficulty: "advanced",
    duration_minutes: 13,
    languages: ["en"],
    tags: ["succession", "will", "estate", "inheritance"],
    content_url: "/content/mod06/retirement-05.json",
    calculator_id: null,
    sources: [{ organization: "Laws of Ghana", url: "https://repository.parliament.gh/handle/123456789/2457" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-07: Consumer Protection & Fraud (3 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod07-fraud-01",
    title: "Common Financial Scams in Ghana",
    module: "MOD-07",
    difficulty: "beginner",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["fraud", "scams", "ponzi", "419", "protection"],
    content_url: "/content/mod07/fraud-01.json",
    calculator_id: null,
    sources: [
      { organization: "Bank of Ghana Fraud Report", url: "https://www.bog.gov.gh" },
      { organization: "SEC Ghana", url: "https://sec.gov.gh" },
    ],
    verified_by: null,
    version: "1.1.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod07-fraud-02",
    title: "Consumer Rights in Ghana's Financial Sector",
    module: "MOD-07",
    difficulty: "beginner",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["consumer rights", "complaints", "bank of ghana", "protection"],
    content_url: "/content/mod07/fraud-02.json",
    calculator_id: null,
    sources: [
      { organization: "Bank of Ghana Consumer Protection", url: "https://www.bog.gov.gh" },
    ],
    verified_by: null,
    version: "1.1.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod07-fraud-03",
    title: "Financial Data Privacy & Security",
    module: "MOD-07",
    difficulty: "beginner",
    duration_minutes: 11,
    languages: ["en"],
    tags: ["privacy", "security", "data", "fraud prevention"],
    content_url: "/content/mod07/fraud-03.json",
    calculator_id: null,
    sources: [
      { organization: "Data Protection Commission Ghana", url: "https://dpc.gov.gh" },
    ],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-08: Credit & Debt Management (4 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod08-credit-01",
    title: "Understanding Credit and Loans",
    module: "MOD-08",
    difficulty: "beginner",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["credit", "loans", "borrowing", "bank", "financial literacy"],
    content_url: "/content/mod08/credit-01.json",
    calculator_id: "loan-amortization-v1",
    sources: [{ organization: "Bank of Ghana — Credit Reporting", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod08-credit-02",
    title: "Interest Rates and APR",
    module: "MOD-08",
    difficulty: "intermediate",
    duration_minutes: 14,
    languages: ["en"],
    tags: ["interest", "apr", "borrowing", "rates", "comparison"],
    content_url: "/content/mod08/credit-02.json",
    calculator_id: "loan-amortization-v1",
    sources: [{ organization: "Bank of Ghana — Monetary Policy", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod08-credit-03",
    title: "Managing Debt and Building Credit",
    module: "MOD-08",
    difficulty: "intermediate",
    duration_minutes: 15,
    languages: ["en"],
    tags: ["debt", "credit score", "repayment", "credit history"],
    content_url: "/content/mod08/credit-03.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana — Credit Reporting", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod08-credit-04",
    title: "Mortgages and Home Financing",
    module: "MOD-08",
    difficulty: "advanced",
    duration_minutes: 14,
    languages: ["en"],
    tags: ["mortgage", "home loan", "property", "housing", "real estate"],
    content_url: "/content/mod08/credit-04.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana — Housing Finance", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },

  // ══════════════════════════════════════════════════════════════════════════
  // MOD-09: International Finance & Remittances (3 lessons)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: "mod09-intl-01",
    title: "Forex and Exchange Rates Explained",
    module: "MOD-09",
    difficulty: "intermediate",
    duration_minutes: 12,
    languages: ["en"],
    tags: ["forex", "exchange rate", "cedi", "currency", "bog"],
    content_url: "/content/mod09/intl-01.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana — Forex Markets", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod09-intl-02",
    title: "Sending and Receiving Money Across Borders",
    module: "MOD-09",
    difficulty: "beginner",
    duration_minutes: 14,
    languages: ["en"],
    tags: ["remittance", "transfer", "diaspora", "cross-border", "momo"],
    content_url: "/content/mod09/intl-02.json",
    calculator_id: null,
    sources: [{ organization: "Bank of Ghana — Payment Systems", url: "https://www.bog.gov.gh" }],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
  {
    id: "mod09-intl-03",
    title: "Diaspora Engagement and Investing in Ghana",
    module: "MOD-09",
    difficulty: "intermediate",
    duration_minutes: 14,
    languages: ["en"],
    tags: ["diaspora", "investment", "ghana", "non-resident", "bonds"],
    content_url: "/content/mod09/intl-03.json",
    calculator_id: null,
    sources: [
      { organization: "Bank of Ghana — Diaspora Remittances", url: "https://www.bog.gov.gh" },
      { organization: "Ghana Investment Promotion Centre", url: "https://www.gipc.gov.gh" },
    ],
    verified_by: null,
    version: "1.0.0",
    last_updated: "2026-05-30",
  },
];

// ─── Load bundled lesson content (for the `content` jsonb column) ────────────

type LessonContent = {
  schema_version: string;
  sections: unknown[];
};

const bundledPath = path.resolve(
  __dirname,
  "..",
  "cediwise-mobile-app",
  "content",
  "bundledLessons.json"
);

let bundledContent: Record<string, LessonContent> = {};
if (fs.existsSync(bundledPath)) {
  bundledContent = JSON.parse(fs.readFileSync(bundledPath, "utf-8"));
  console.log(`  📦  Loaded content for ${Object.keys(bundledContent).length} lessons from bundledLessons.json`);
} else {
  console.warn(`  ⚠  bundledLessons.json not found at ${bundledPath} — content column will not be seeded`);
}

// ─── Seed runner ──────────────────────────────────────────────────────────────

async function seedLessons(): Promise<void> {
  console.log(`\n🌱  Seeding ${LESSONS.length} lessons to ${SUPABASE_URL}\n`);

  let successCount = 0;
  let errorCount = 0;

  for (const lesson of LESSONS) {
    const payload: Record<string, unknown> = {
      ...lesson,
      last_updated: new Date(lesson.last_updated).toISOString(),
    };

    // Attach content from bundledLessons.json if available
    const content = bundledContent[lesson.id];
    if (content) {
      payload.content = content;
    }

    const { error } = await supabase.from("lessons").upsert(payload, {
      onConflict: "id",
    });

    if (error) {
      console.error(`  ✗  ${lesson.id} — ${error.message}`);
      errorCount++;
    } else {
      const sectionCount = content?.sections?.length ?? "—";
      console.log(`  ✓  ${lesson.id}  (${lesson.module} · ${lesson.title})  [${sectionCount} sections]`);
      successCount++;
    }
  }

  console.log(`\n─────────────────────────────────────────────`);
  console.log(`  ✅  ${successCount} lessons upserted successfully`);
  if (errorCount > 0) {
    console.log(`  ❌  ${errorCount} lessons failed`);
  }
  console.log(`─────────────────────────────────────────────\n`);

  if (errorCount > 0) process.exit(1);
}

seedLessons().catch((err) => {
  console.error("\n❌  Unexpected error:", err);
  process.exit(1);
});
