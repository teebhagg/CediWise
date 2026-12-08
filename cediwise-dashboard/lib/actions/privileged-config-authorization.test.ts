import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, createClient, isAdmin } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  isAdmin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  listMobileUpdatePolicies,
  publishMobileUpdatePolicy,
} from "./app-versions";
import {
  listMobileFeatureFlags,
  saveMobileFeatureFlag,
} from "./mobile-feature-flags";
import {
  listPublishedLiteracyContent,
  publishLiteracyGlossaryTerm,
  publishLiteracyQuiz,
  unpublishLiteracyContent,
} from "./literacy-content";
import { createTaxConfig, listTaxConfigs } from "./tax-config";
import { fetchTaxSourcePreview } from "./tax-source-actions";

const deniedActions: Array<[string, () => Promise<unknown>]> = [
  ["list tax configurations", () => listTaxConfigs()],
  ["fetch tax source preview", () => fetchTaxSourcePreview()],
  [
    "create tax configuration",
    () => createTaxConfig({
      country: "ghana",
      currency: "GHS",
      year: 2026,
      status: "draft",
      bracket_period: "monthly",
      employee_ssnit_rate: 0.055,
      nhif_transfer_rate: 0.025,
      employer_ssnit_rate: 0.13,
      employer_tier2_rate: 0.025,
      ssnit_monthly_cap: 69000,
      paye_brackets: [{ band_width: 588, rate: 0 }, { band_width: null, rate: 0.05 }],
      effective_from: null,
      rule_version: null,
      source_url: null,
    }),
  ],
  ["list app update policies", () => listMobileUpdatePolicies()],
  [
    "publish app update policy",
    () =>
      publishMobileUpdatePolicy({
        platform: "ios",
        version: "1.2.0",
        minimumSupportedVersion: "1.1.0",
        releaseNotes: "Synthetic test",
      }),
  ],
  ["list remote feature flags", () => listMobileFeatureFlags()],
  [
    "save remote feature flag",
    () =>
      saveMobileFeatureFlag({
        flagKey: "value_first_onboarding_v1",
        enabled: false,
        rolloutPercentage: 0,
        platform: "all",
        minimumAppVersion: "1.0.0",
      }),
  ],
  ["list published literacy content", () => listPublishedLiteracyContent()],
  [
    "publish literacy quiz",
    () =>
      publishLiteracyQuiz({
        lessonId: "lesson-1",
        version: "1.0.0",
        sourceLabel: "Synthetic test source",
        questions: [
          {
            id: "question-1",
            question: "Synthetic question",
            options: ["A", "B"],
            correctIndex: 0,
            explanation: "Synthetic explanation",
          },
        ],
      }),
  ],
  [
    "publish literacy glossary term",
    () =>
      publishLiteracyGlossaryTerm({
        id: "synthetic-term",
        version: "1.0.0",
        term: "Synthetic term",
        definition: "Synthetic definition",
        tags: ["synthetic"],
        sourceLabel: "Synthetic test source",
      }),
  ],
  [
    "unpublish literacy content",
    () => unpublishLiteracyContent({ kind: "glossary", id: "synthetic-term" }),
  ],
];

describe("privileged configuration action authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "user@example.test" } },
        }),
      },
    });
    isAdmin.mockResolvedValue(false);
  });

  it.each(deniedActions)(
    "denies a signed-in non-admin from %s before service-role access",
    async (_name, action) => {
      await expect(action()).rejects.toThrow("Unauthorized");
      expect(createAdminClient).not.toHaveBeenCalled();
    },
  );
});
