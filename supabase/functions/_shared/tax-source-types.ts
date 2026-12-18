export type TaxSourceEvidence = {
  source_name: "GRA PAYE" | "SSNIT contribution guidance" | "SSNIT public notice" | "SSNIT notice PDF";
  source_url: string;
  retrieved_at: string;
  content_sha256: string;
  effective_from: string;
  extracted_fields: string[];
};

export type ScrapedTaxSourcePreview = {
  country: "ghana";
  currency: "GHS";
  year: number;
  bracket_period: "monthly";
  employee_ssnit_rate: number;
  employer_ssnit_rate: number;
  employer_tier2_rate: number;
  nhif_transfer_rate: number;
  ssnit_monthly_cap: number;
  ssnit_minimum_insurable_earnings: number;
  ssnit_maximum_contribution: number;
  ssnit_minimum_contribution: number;
  paye_brackets: Array<{ band_width: number | null; rate: number }>;
  effective_from: string;
  rule_version: string;
  source_url: string;
  source_evidence: TaxSourceEvidence[];
};
