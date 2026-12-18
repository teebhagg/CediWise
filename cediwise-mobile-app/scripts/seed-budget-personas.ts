/**
 * Seed Budget Data for 3 Test Personas
 *
 * Creates realistic 12-month budget history for:
 * 1. Travel Influencer (1389a0bd-2fd3-45ee-959e-482d28f651f9)
 * 2. Fashion Enthusiast/Model (1a79866a-1bbd-47fd-b507-88c2f94269ce)
 * 3. Tech Enthusiast (ea09544b-0d92-4897-a7fb-b07906594985)
 *
 * The dataset runs from one year ago through the current month and uses a
 * deterministic pseudo-random generator so reruns stay stable. It seeds the
 * rule-based budget engine mode and keeps a single Savings bucket while
 * treating Emergency as an uncapped Needs category.
 *
 * Run: npx tsx scripts/seed-budget-personas.ts
 *
 * Requires: EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local
 */

import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";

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

const appRoot = path.resolve(__dirname, "..");
const envPaths = [
  path.join(__dirname, ".env"),
  path.join(appRoot, ".env"),
  path.join(appRoot, ".env.local"),
];
const envVars = envPaths.reduce(
  (acc, envPath) => ({ ...acc, ...loadEnv(envPath) }),
  {} as Record<string, string>
);

const SUPABASE_URL =
  envVars.SUPABASE_URL ??
  envVars.EXPO_PUBLIC_SUPABASE_URL ??
  process.env.SUPABASE_URL ??
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  "";
const SUPABASE_SERVICE_ROLE_KEY =
  envVars.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "\n❌  Missing EXPO_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n" +
      "    Add to cediwise-mobile-app/.env.local:\n" +
      "      EXPO_PUBLIC_SUPABASE_URL=...\n" +
      "      SUPABASE_SERVICE_ROLE_KEY=... (Supabase -> Settings -> API)\n"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

type BudgetEngineMode =
  | "recommend_only"
  | "auto_apply_safe_rules"
  | "manual_off";

type CategorySeed = {
  name: string;
  limitAmount: number;
  spendBase: number;
  variance: number;
  trend?: "increasing" | "stable" | "decreasing";
  transactionsPerCycle?: { min: number; max: number };
};

type Persona = {
  userId: string;
  name: string;
  displayName: string;
  paydayDay: number;
  budgetEngineMode: BudgetEngineMode;
  interests: string[];
  lifeStage: "student" | "young_professional" | "family" | "retiree";
  income: {
    primary: number;
    side?: number;
  };
  profile: {
    strategy: "survival" | "balanced" | "aggressive";
    primaryGoal: "emergency_fund" | "project" | "investment";
    rent: number;
    titheRemittance: number;
    debtObligations: number;
    utilitiesTotal: number;
    utilitiesEcg: number;
    utilitiesWater: number;
    needsPct: number;
    wantsPct: number;
    savingsPct: number;
  };
  categories: {
    needs: CategorySeed[];
    wants: CategorySeed[];
    savings: CategorySeed[];
  };
  monthlyIncomeFactor: [number, number];
  monthlySpendFactor: [number, number];
  specialSpikes: {
    cycleIndex: number;
    category: string;
    amount: number;
    note: string;
  }[];
};

type CycleSeed = {
  id: string;
  startDate: string;
  endDate: string;
  paydayDay: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
};

type GeneratedTransaction = {
  id: string;
  user_id: string;
  cycle_id: string;
  bucket: "needs" | "wants" | "savings";
  category_id: string | null;
  amount: number;
  note: string | null;
  occurred_at: string;
  source: string;
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let t = hashString(seed) || 1;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBetween(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

function randomIntBetween(rng: () => number, min: number, max: number): number {
  return Math.floor(randomBetween(rng, min, max + 1));
}

function clamp(min: number, value: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function splitAmount(total: number, count: number, rng: () => number): number[] {
  if (count <= 1) return [Math.round(total * 100) / 100];
  const weights = Array.from({ length: count }, () => 0.65 + rng());
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const raw = weights.map((weight) => (weight / weightSum) * total);
  const rounded = raw.map((n) => Math.round(n * 100) / 100);
  const diff =
    Math.round(
      (total - rounded.reduce((sum, amount) => sum + amount, 0)) * 100
    ) / 100;
  rounded[rounded.length - 1] = Math.round((rounded[rounded.length - 1] + diff) * 100) / 100;
  return rounded.map((n) => Math.max(0.01, n));
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function toISODate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function generateUUID(rng: () => number): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(rng() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function computePaydayCycle(baseDate: Date, paydayDay: number) {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const day = Math.min(
    Math.max(1, paydayDay),
    new Date(year, month + 1, 0).getDate()
  );
  const thisMonthPayday = new Date(year, month, day, 12, 0, 0, 0);
  const start =
    baseDate.getTime() >= thisMonthPayday.getTime()
      ? thisMonthPayday
      : addMonths(thisMonthPayday, -1);
  const nextPayday = addMonths(thisMonthPayday, 1);
  const end = new Date(nextPayday);
  end.setDate(end.getDate() - 1);
  return { start, end };
}

function cycleMonthDate(monthsBack: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - monthsBack, 15, 12, 0, 0, 0);
}

function formatMoney(value: number): string {
  return `₵${Math.round(value).toLocaleString()}`;
}

function makeCategoryNote(categoryName: string, rng: () => number): string {
  const notes: Record<string, string[]> = {
    Rent: ["Monthly rent", "Rent balance", "Landlord payment"],
    Groceries: ["Market run", "Groceries top-up", "Household food"],
    Transport: ["Commute fare", "Fuel top-up", "Ride-hailing"],
    ECG: ["Electricity token", "ECG bill", "Power top-up"],
    "Ghana Water": ["Water bill", "Water top-up"],
    Trash: ["Waste collection fee"],
    Emergency: ["Unexpected expense", "Urgent medical bill", "Family emergency support", "Repair"],
    Travel: ["Travel booking", "Trip expense", "Transport for content shoot"],
    "Dining Out": ["Lunch out", "Dinner with friends", "Cafe stop"],
    Clothing: ["Wardrobe update", "Retail purchase", "Tailor deposit"],
    "Shoes & Accessories": ["Shoes purchase", "Accessories"],
    "Self-care": ["Salon visit", "Spa appointment", "Beauty restock"],
    "Data Bundles": ["Internet top-up", "Data bundle"],
    Subscriptions: ["Streaming renewal", "Subscription payment"],
    Gadgets: ["Phone accessory", "Tech purchase", "Laptop accessory"],
    Games: ["Game purchase", "Gaming top-up"],
    "Skills & Courses": ["Course payment", "Workshop fee"],
    Entertainment: ["Movie night", "Event ticket"],
    Savings: ["Savings transfer", "Unspent rollover", "Automatic savings"],
  };
  const list = notes[categoryName] ?? [`${categoryName} expense`];
  return list[Math.floor(rng() * list.length)]!;
}

function computeMonthlyTransactionTotal(
  category: CategorySeed,
  rng: () => number,
  cycleIndex: number,
  totalCycles: number,
  spendFactor: number
): number {
  const seasonal = 1 + Math.sin(((cycleIndex + 1) / totalCycles) * Math.PI * 2) * 0.07;
  const trend =
    category.trend === "increasing"
      ? 0.94 + cycleIndex * 0.02
      : category.trend === "decreasing"
      ? 1.12 - cycleIndex * 0.015
      : 1;
  const variance = randomBetween(rng, 1 - category.variance, 1 + category.variance);
  const savingsBehavior = category.name === "Savings" ? randomBetween(rng, 0.72, 1.0) : 1;
  return Math.max(
    0,
    Math.round(
      category.spendBase * seasonal * trend * variance * savingsBehavior * spendFactor * 100
    ) / 100
  );
}

function addSpecialSpike(
  persona: Persona,
  cycleIndex: number,
  categoryName: string,
  runningTotal: number
): number {
  const spike = persona.specialSpikes.find(
    (s) => s.cycleIndex === cycleIndex && s.category === categoryName
  );
  return spike ? runningTotal + spike.amount : runningTotal;
}

const PERSONAS: Persona[] = [
  {
    userId: "1389a0bd-2fd3-45ee-959e-482d28f651f9",
    name: "Travel Influencer",
    displayName: "Ama",
    paydayDay: 20,
    budgetEngineMode: "recommend_only",
    interests: ["Travel", "Food", "Content Creation"],
    lifeStage: "young_professional",
    income: {
      primary: 12400,
      side: 2800,
    },
    profile: {
      strategy: "balanced",
      primaryGoal: "project",
      rent: 3200,
      titheRemittance: 150,
      debtObligations: 650,
      utilitiesTotal: 620,
      utilitiesEcg: 420,
      utilitiesWater: 200,
      needsPct: 0.42,
      wantsPct: 0.34,
      savingsPct: 0.24,
    },
    categories: {
      needs: [
        { name: "Rent", limitAmount: 3200, spendBase: 3200, variance: 0.02 },
        { name: "Groceries", limitAmount: 900, spendBase: 960, variance: 0.18 },
        { name: "Transport", limitAmount: 700, spendBase: 820, variance: 0.28 },
        { name: "ECG", limitAmount: 420, spendBase: 420, variance: 0.12 },
        { name: "Ghana Water", limitAmount: 200, spendBase: 190, variance: 0.1 },
        { name: "Trash", limitAmount: 60, spendBase: 50, variance: 0.08 },
        { name: "Emergency", limitAmount: 0, spendBase: 850, variance: 0.45, transactionsPerCycle: { min: 1, max: 2 } },
      ],
      wants: [
        { name: "Travel", limitAmount: 2600, spendBase: 2400, variance: 0.5, trend: "increasing" },
        { name: "Dining Out", limitAmount: 1100, spendBase: 980, variance: 0.24 },
        { name: "Clothing", limitAmount: 800, spendBase: 760, variance: 0.3 },
        { name: "Data Bundles", limitAmount: 500, spendBase: 470, variance: 0.16 },
        { name: "Entertainment", limitAmount: 380, spendBase: 360, variance: 0.24 },
        { name: "Self-care", limitAmount: 320, spendBase: 300, variance: 0.18 },
      ],
      savings: [{ name: "Savings", limitAmount: 2900, spendBase: 2500, variance: 0.14 }],
    },
    monthlyIncomeFactor: [0.84, 1.18],
    monthlySpendFactor: [0.92, 1.18],
    specialSpikes: [
      { cycleIndex: 1, category: "Travel", amount: 2600, note: "Destination shoot trip" },
      { cycleIndex: 3, category: "Emergency", amount: 1200, note: "Clinic bill after a long trip" },
      { cycleIndex: 4, category: "Clothing", amount: 1400, note: "Festival wardrobe refresh" },
      { cycleIndex: 7, category: "Travel", amount: 2200, note: "Weekend retreat and content shoot" },
      { cycleIndex: 10, category: "Travel", amount: 3100, note: "Year-end brand trip" },
    ],
  },
  {
    userId: "1a79866a-1bbd-47fd-b507-88c2f94269ce",
    name: "Fashion Enthusiast/Model",
    displayName: "Efua",
    paydayDay: 1,
    budgetEngineMode: "manual_off",
    interests: ["Fashion", "Beauty", "Content Creation"],
    lifeStage: "young_professional",
    income: {
      primary: 15200,
      side: 4300,
    },
    profile: {
      strategy: "aggressive",
      primaryGoal: "investment",
      rent: 4200,
      titheRemittance: 200,
      debtObligations: 900,
      utilitiesTotal: 780,
      utilitiesEcg: 520,
      utilitiesWater: 260,
      needsPct: 0.39,
      wantsPct: 0.39,
      savingsPct: 0.22,
    },
    categories: {
      needs: [
        { name: "Rent", limitAmount: 4200, spendBase: 4200, variance: 0.01 },
        { name: "Groceries", limitAmount: 950, spendBase: 1020, variance: 0.16 },
        { name: "Transport", limitAmount: 850, spendBase: 900, variance: 0.2 },
        { name: "ECG", limitAmount: 520, spendBase: 540, variance: 0.12 },
        { name: "Ghana Water", limitAmount: 260, spendBase: 240, variance: 0.1 },
        { name: "Trash", limitAmount: 60, spendBase: 55, variance: 0.05 },
        { name: "Emergency", limitAmount: 0, spendBase: 700, variance: 0.5, transactionsPerCycle: { min: 1, max: 2 } },
      ],
      wants: [
        { name: "Clothing", limitAmount: 3000, spendBase: 2600, variance: 0.34, trend: "increasing" },
        { name: "Shoes & Accessories", limitAmount: 1100, spendBase: 980, variance: 0.32 },
        { name: "Self-care", limitAmount: 900, spendBase: 820, variance: 0.24 },
        { name: "Data Bundles", limitAmount: 420, spendBase: 380, variance: 0.12 },
        { name: "Dining Out", limitAmount: 1300, spendBase: 1180, variance: 0.26 },
        { name: "Entertainment", limitAmount: 600, spendBase: 560, variance: 0.22 },
        { name: "Travel", limitAmount: 900, spendBase: 820, variance: 0.18 },
      ],
      savings: [{ name: "Savings", limitAmount: 3600, spendBase: 3100, variance: 0.18 }],
    },
    monthlyIncomeFactor: [0.78, 1.2],
    monthlySpendFactor: [0.95, 1.22],
    specialSpikes: [
      { cycleIndex: 0, category: "Clothing", amount: 2200, note: "Season launch wardrobe buy" },
      { cycleIndex: 2, category: "Emergency", amount: 900, note: "Wardrobe alteration rush fee" },
      { cycleIndex: 5, category: "Self-care", amount: 1300, note: "Content shoot beauty prep" },
      { cycleIndex: 6, category: "Travel", amount: 1800, note: "Client trip and event travel" },
      { cycleIndex: 8, category: "Clothing", amount: 2800, note: "Runway season shopping spree" },
      { cycleIndex: 11, category: "Emergency", amount: 1600, note: "Urgent medical bill" },
    ],
  },
  {
    userId: "ea09544b-0d92-4897-a7fb-b07906594985",
    name: "Tech Enthusiast",
    displayName: "Kwame",
    paydayDay: 25,
    budgetEngineMode: "auto_apply_safe_rules",
    interests: ["Tech", "Gaming", "Business"],
    lifeStage: "young_professional",
    income: {
      primary: 8200,
      side: 2500,
    },
    profile: {
      strategy: "balanced",
      primaryGoal: "investment",
      rent: 2600,
      titheRemittance: 120,
      debtObligations: 400,
      utilitiesTotal: 520,
      utilitiesEcg: 360,
      utilitiesWater: 160,
      needsPct: 0.48,
      wantsPct: 0.3,
      savingsPct: 0.22,
    },
    categories: {
      needs: [
        { name: "Rent", limitAmount: 2600, spendBase: 2600, variance: 0.01 },
        { name: "Groceries", limitAmount: 900, spendBase: 850, variance: 0.14 },
        { name: "Transport", limitAmount: 550, spendBase: 540, variance: 0.16 },
        { name: "ECG", limitAmount: 360, spendBase: 350, variance: 0.1 },
        { name: "Ghana Water", limitAmount: 160, spendBase: 150, variance: 0.08 },
        { name: "Trash", limitAmount: 50, spendBase: 45, variance: 0.04 },
        { name: "Emergency", limitAmount: 0, spendBase: 600, variance: 0.42, transactionsPerCycle: { min: 1, max: 2 } },
      ],
      wants: [
        { name: "Data Bundles", limitAmount: 420, spendBase: 400, variance: 0.12 },
        { name: "Subscriptions", limitAmount: 260, spendBase: 240, variance: 0.06 },
        { name: "Gadgets", limitAmount: 900, spendBase: 720, variance: 0.45, trend: "increasing" },
        { name: "Games", limitAmount: 220, spendBase: 190, variance: 0.3 },
        { name: "Dining Out", limitAmount: 520, spendBase: 480, variance: 0.2 },
        { name: "Skills & Courses", limitAmount: 420, spendBase: 360, variance: 0.18 },
      ],
      savings: [{ name: "Savings", limitAmount: 2600, spendBase: 2100, variance: 0.14 }],
    },
    monthlyIncomeFactor: [0.88, 1.08],
    monthlySpendFactor: [0.88, 1.08],
    specialSpikes: [
      { cycleIndex: 1, category: "Gadgets", amount: 1900, note: "Laptop repair and SSD upgrade" },
      { cycleIndex: 2, category: "Emergency", amount: 700, note: "Mother's hospital contribution" },
      { cycleIndex: 4, category: "Skills & Courses", amount: 850, note: "Cloud certification fee" },
      { cycleIndex: 6, category: "Games", amount: 600, note: "Console game bundle" },
      { cycleIndex: 8, category: "Gadgets", amount: 1500, note: "New phone deposit" },
      { cycleIndex: 10, category: "Emergency", amount: 950, note: "Urgent family support" },
    ],
  },
];

async function wipeExistingBudgetRows(userId: string): Promise<void> {
  const tables = [
    "budget_transactions",
    "spending_patterns",
    "budget_categories",
    "budget_cycles",
    "income_sources",
  ] as const;

  for (const table of tables) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId);
    if (error) {
      throw new Error(`Failed to clear ${table}: ${error.message}`);
    }
  }
}

function buildCategoryKey(
  cycleId: string,
  bucket: "needs" | "wants" | "savings",
  name: string
): string {
  return `${cycleId}:${bucket}:${name}`;
}

function buildNote(categoryName: string, rng: () => number): string {
  return makeCategoryNote(categoryName, rng);
}

async function seedPersona(persona: Persona): Promise<void> {
  console.log(`\n📊 Seeding ${persona.name} (${persona.userId.substring(0, 8)}...)`);
  const rng = createRng(persona.userId);
  const cycles: CycleSeed[] = [];

  for (let i = 11; i >= 0; i--) {
    const cycleDate = cycleMonthDate(i);
    const { start, end } = computePaydayCycle(cycleDate, persona.paydayDay);
    cycles.push({
      id: generateUUID(rng),
      startDate: toISODate(start),
      endDate: toISODate(end),
      paydayDay: persona.paydayDay,
      needsPct: persona.profile.needsPct,
      wantsPct: persona.profile.wantsPct,
      savingsPct: persona.profile.savingsPct,
    });
  }

  await wipeExistingBudgetRows(persona.userId);

  const nowIso = new Date().toISOString();
  const profileUpsert = await supabase.from("profiles").upsert({
    id: persona.userId,
    payday_day: persona.paydayDay,
    interests: persona.interests,
    updated_at: nowIso,
    setup_completed: true,
    stable_salary: persona.income.primary,
    auto_tax: true,
    side_income: persona.income.side ?? 0,
    rent: persona.profile.rent,
    tithe_remittance: persona.profile.titheRemittance,
    debt_obligations: persona.profile.debtObligations,
    utilities_mode: "general",
    utilities_total: persona.profile.utilitiesTotal,
    utilities_ecg: persona.profile.utilitiesEcg,
    utilities_water: persona.profile.utilitiesWater,
    primary_goal: persona.profile.primaryGoal,
    strategy: persona.profile.strategy,
    needs_pct: persona.profile.needsPct,
    wants_pct: persona.profile.wantsPct,
    savings_pct: persona.profile.savingsPct,
    enable_auto_reallocation: persona.budgetEngineMode === "auto_apply_safe_rules",
    rollover_enabled: true,
  });
  if (profileUpsert.error) {
    console.error(`  ✗ Profile: ${profileUpsert.error.message}`);
    return;
  }
  console.log(`  ✓ Profile seeded as ${persona.budgetEngineMode.replaceAll("_", " ")}`);

  const incomeSources = [
    {
      id: generateUUID(rng),
      user_id: persona.userId,
      name: "Primary Salary",
      type: "primary",
      amount: persona.income.primary,
      apply_deductions: true,
      updated_at: nowIso,
    },
  ];
  if (persona.income.side && persona.income.side > 0) {
    incomeSources.push({
      id: generateUUID(rng),
      user_id: persona.userId,
      name: "Side Income",
      type: "side",
      amount: persona.income.side,
      apply_deductions: false,
      updated_at: nowIso,
    });
  }
  const incomeUpsert = await supabase.from("income_sources").upsert(incomeSources);
  if (incomeUpsert.error) {
    console.error(`  ✗ Income sources: ${incomeUpsert.error.message}`);
    return;
  }
  console.log(
    `  ✓ Income sources seeded (${incomeSources.map((src) => formatMoney(src.amount)).join(" + ")})`
  );

  const { error: cycleError } = await supabase.from("budget_cycles").upsert(
    cycles.map((cycle) => ({
      id: cycle.id,
      user_id: persona.userId,
      start_date: cycle.startDate,
      end_date: cycle.endDate,
      payday_day: cycle.paydayDay,
      needs_pct: cycle.needsPct,
      wants_pct: cycle.wantsPct,
      savings_pct: cycle.savingsPct,
      updated_at: nowIso,
    })),
    {
      onConflict: "user_id,start_date,end_date",
    }
  );
  if (cycleError) {
    console.error(`  ✗ Budget cycles: ${cycleError.message}`);
    return;
  }
  console.log(`  ✓ ${cycles.length} budget cycles`);

  const categoryIdByKey = new Map<string, string>();
  let sortOrder = 0;
  for (const cycle of cycles) {
    for (const bucket of ["needs", "wants", "savings"] as const) {
      for (const cat of persona.categories[bucket]) {
        const id = generateUUID(rng);
        categoryIdByKey.set(buildCategoryKey(cycle.id, bucket, cat.name), id);
        const { error } = await supabase.from("budget_categories").upsert({
          id,
          user_id: persona.userId,
          cycle_id: cycle.id,
          bucket,
          name: cat.name,
          limit_amount: cat.limitAmount,
          is_custom: false,
          sort_order: sortOrder++,
          updated_at: nowIso,
        });
        if (error) {
          console.error(`  ✗ Category ${cat.name}: ${error.message}`);
        }
      }
    }
  }
  console.log(`  ✓ Categories for ${cycles.length} cycles`);

  const transactions: GeneratedTransaction[] = [];
  for (let cycleIndex = 0; cycleIndex < cycles.length; cycleIndex++) {
    const cycle = cycles[cycleIndex]!;
    const cycleStart = new Date(cycle.startDate);
    const cycleEnd = new Date(cycle.endDate);
    const cycleRng = createRng(`${persona.userId}:${cycle.id}`);
    const spendFactor = randomBetween(
      cycleRng,
      persona.monthlySpendFactor[0],
      persona.monthlySpendFactor[1]
    );

    for (const bucket of ["needs", "wants", "savings"] as const) {
      for (const cat of persona.categories[bucket]) {
        const categoryId = categoryIdByKey.get(
          buildCategoryKey(cycle.id, bucket, cat.name)
        );
        if (!categoryId) continue;

        let total = computeMonthlyTransactionTotal(
          cat,
          cycleRng,
          cycleIndex,
          cycles.length,
          spendFactor
        );
        total = addSpecialSpike(persona, cycleIndex, cat.name, total);
        if (cat.name === "Emergency") {
          total = Math.max(total, Math.round(randomBetween(cycleRng, 350, 1600)));
        }

        const transactionCount = clamp(
          1,
          cat.transactionsPerCycle
            ? randomIntBetween(cycleRng, cat.transactionsPerCycle.min, cat.transactionsPerCycle.max)
            : bucket === "savings"
              ? randomIntBetween(cycleRng, 1, 2)
              : bucket === "needs"
                ? randomIntBetween(cycleRng, 2, 4)
                : randomIntBetween(cycleRng, 2, 5),
          6
        );

        const amounts = splitAmount(total, transactionCount, cycleRng);
        const spacing = (cycleEnd.getTime() - cycleStart.getTime()) / (transactionCount + 1);

        for (let i = 0; i < transactionCount; i++) {
          const jitterDays = Math.round(randomBetween(cycleRng, -3, 3) * 86400000);
          const occurredAt = new Date(
            cycleStart.getTime() + spacing * (i + 1) + jitterDays
          );
          if (occurredAt < cycleStart) occurredAt.setTime(cycleStart.getTime());
          if (occurredAt > cycleEnd) occurredAt.setTime(cycleEnd.getTime());

          transactions.push({
            id: generateUUID(cycleRng),
            user_id: persona.userId,
            cycle_id: cycle.id,
            bucket,
            category_id: categoryId,
            amount: amounts[i] ?? 0,
            note:
              i === 0
                ? buildNote(cat.name, cycleRng)
                : `${cat.name} (${i + 1}/${transactionCount})`,
            occurred_at: occurredAt.toISOString(),
            source: "manual",
          });
        }
      }
    }
  }

  const batchSize = 100;
  for (let i = 0; i < transactions.length; i += batchSize) {
    const batch = transactions.slice(i, i + batchSize);
    const { error } = await supabase.from("budget_transactions").insert(batch);
    if (error) {
      console.error(`  ✗ Transactions batch ${i / batchSize + 1}: ${error.message}`);
    }
  }
  console.log(`  ✓ ${transactions.length} transactions over 12 months`);

  const spendingPatterns: {
    user_id: string;
    category_id: string;
    cycle_id: string;
    avg_spent: number;
    trend: string;
    variance: number;
    last_calculated_at: string;
  }[] = [];

  const categoryNames = Array.from(
    new Set(
      [...persona.categories.needs, ...persona.categories.wants, ...persona.categories.savings].map(
        (c) => c.name
      )
    )
  );

  for (const categoryName of categoryNames) {
    const mostRecentCycle = cycles[cycles.length - 1]!;
    const categoryBucket = persona.categories.needs.some((c) => c.name === categoryName)
      ? "needs"
      : persona.categories.wants.some((c) => c.name === categoryName)
        ? "wants"
        : "savings";
    const mostRecentCategoryId = categoryIdByKey.get(
      buildCategoryKey(mostRecentCycle.id, categoryBucket, categoryName)
    );
    if (!mostRecentCategoryId) continue;

    const perCycleTotals = cycles
      .map((cycle) => {
        const catId = categoryIdByKey.get(
          buildCategoryKey(cycle.id, categoryBucket, categoryName)
        );
        if (!catId) return null;
        return transactions
          .filter((t) => t.category_id === catId)
          .reduce((sum, t) => sum + t.amount, 0);
      })
      .filter((n): n is number => typeof n === "number");

    if (perCycleTotals.length === 0) continue;

    const avgSpent =
      perCycleTotals.reduce((sum, amount) => sum + amount, 0) / perCycleTotals.length;
    const variance =
      perCycleTotals.length > 1
        ? Math.sqrt(
            perCycleTotals.reduce(
              (sum, amount) => sum + Math.pow(amount - avgSpent, 2),
              0
            ) / perCycleTotals.length
          )
        : 0;

    let trend: "increasing" | "stable" | "decreasing" = "stable";
    const definition =
      persona.categories.needs.find((c) => c.name === categoryName) ??
      persona.categories.wants.find((c) => c.name === categoryName) ??
      persona.categories.savings.find((c) => c.name === categoryName);
    if (definition?.trend === "increasing" || definition?.trend === "decreasing") {
      trend = definition.trend;
    } else if (perCycleTotals.length >= 6) {
      const midpoint = Math.floor(perCycleTotals.length / 2);
      const firstAvg =
        perCycleTotals.slice(0, midpoint).reduce((sum, amount) => sum + amount, 0) /
        Math.max(1, midpoint);
      const secondAvg =
        perCycleTotals.slice(midpoint).reduce((sum, amount) => sum + amount, 0) /
        Math.max(1, perCycleTotals.length - midpoint);
      if (secondAvg > firstAvg * 1.12) trend = "increasing";
      if (secondAvg < firstAvg * 0.88) trend = "decreasing";
    }

    spendingPatterns.push({
      user_id: persona.userId,
      category_id: mostRecentCategoryId,
      cycle_id: mostRecentCycle.id,
      avg_spent: Math.round(avgSpent * 100) / 100,
      trend,
      variance: Math.round(variance * 100) / 100,
      last_calculated_at: nowIso,
    });
  }

  if (spendingPatterns.length > 0) {
    const { error } = await supabase.from("spending_patterns").upsert(spendingPatterns, {
      onConflict: "category_id,cycle_id",
    });
    if (error) {
      console.error(`  ✗ Spending patterns: ${error.message}`);
    } else {
      console.log(`  ✓ ${spendingPatterns.length} spending patterns`);
    }
  }

  console.log(
    `  ✅ ${persona.name} seeded with ${cycles.length} cycles from ${cycles[0]?.startDate} to ${cycles[cycles.length - 1]?.endDate}\n`
  );
}

async function main() {
  console.log("\n🌱 Seeding Budget Data for 3 Test Personas\n");
  console.log("═══════════════════════════════════════════════════════════\n");

  for (const persona of PERSONAS) {
    try {
      await seedPersona(persona);
    } catch (error) {
      console.error(`\n❌ Error seeding ${persona.name}:`, error);
    }
  }

  console.log("═══════════════════════════════════════════════════════════");
  console.log("✅ Seeding complete!\n");
}

main().catch((err) => {
  console.error("\n❌ Unexpected error:", err);
  process.exit(1);
});
