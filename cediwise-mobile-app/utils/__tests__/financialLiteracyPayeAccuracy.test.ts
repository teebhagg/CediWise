import bundledLessons from "@/content/bundledLessons.json";
import { GLOSSARY } from "@/constants/glossary";
import { LESSON_QUIZZES } from "@/constants/quizzes";

const residentAnnualBands = [
  { width: 7_056, rate: 0 },
  { width: 960, rate: 0.05 },
  { width: 1_200, rate: 0.1 },
  { width: 34_800, rate: 0.175 },
  { width: 192_000, rate: 0.25 },
  { width: 363_984, rate: 0.3 },
  { width: Number.POSITIVE_INFINITY, rate: 0.35 },
];

function calculateAnnualPaye(chargeableIncome: number): number {
  let remaining = chargeableIncome;
  let tax = 0;

  for (const band of residentAnnualBands) {
    const taxableInBand = Math.min(remaining, band.width);
    tax += taxableInBand * band.rate;
    remaining -= taxableInBand;
    if (remaining <= 0) break;
  }

  return Number(tax.toFixed(2));
}

describe("2026 resident PAYE learning content", () => {
  it("matches the official annual schedule at representative income points", () => {
    expect(calculateAnnualPaye(7_056)).toBe(0);
    expect(calculateAnnualPaye(8_016)).toBe(48);
    expect(calculateAnnualPaye(9_216)).toBe(168);
    expect(calculateAnnualPaye(44_016)).toBe(6_258);
    expect(calculateAnnualPaye(48_000)).toBe(7_254);
    expect(calculateAnnualPaye(50_000)).toBe(7_754);
    expect(calculateAnnualPaye(600_000)).toBe(163_453.2);
    expect(calculateAnnualPaye(600_001)).toBe(163_453.55);
  });

  it("keeps the bundled lesson bands and examples aligned with the schedule", () => {
    const lesson = bundledLessons["mod02-tax-02"];
    const table = lesson.sections.find((section) => section.type === "table");
    expect(table).toBeDefined();
    if (!table) throw new Error("The bundled PAYE lesson is missing its annual band table");

    expect(table.rows).toEqual([
      ["First 7,056", "0% (tax-free)"],
      ["7,057 – 8,016", "5%"],
      ["8,017 – 9,216", "10%"],
      ["9,217 – 44,016", "17.5%"],
      ["44,017 – 236,016", "25%"],
      ["236,017 – 600,000", "30%"],
      ["600,001 and above", "35%"],
    ]);

    const kofiExample = lesson.sections.find(
      (section) => section.type === "example" && section.title === "Kofi's PAYE Calculation",
    );
    expect(kofiExample).toBeDefined();
    if (!kofiExample) throw new Error("The bundled PAYE lesson is missing Kofi's example");
    expect(kofiExample.content).toContain("GHS 7,254");
    expect(kofiExample.content).toContain("GHS 604.50/month");
  });

  it("uses correct PAYE examples in the quiz and glossary", () => {
    const quiz = LESSON_QUIZZES["mod02-tax-02"];
    expect(quiz[0].options[quiz[0].correctIndex]).toContain("GHS 7,254");
    expect(quiz[1].options[quiz[1].correctIndex]).toContain("GHS 7,754");
    expect(quiz[2].options[quiz[2].correctIndex]).toContain("GHS 6,594");
    const filingQuestion = LESSON_QUIZZES["mod02-tax-01"][2];
    expect(filingQuestion.explanation).toContain("annual income returns");
    expect(filingQuestion.explanation).toContain("quarterly");

    const selfEmployedPensionQuestion = LESSON_QUIZZES["mod06-retirement-01"][0];
    expect(selfEmployedPensionQuestion.explanation).toContain("SEED");

    const payeGlossaryEntry = GLOSSARY.find((entry) => entry.term === "PAYE");
    expect(payeGlossaryEntry).toBeDefined();
    if (!payeGlossaryEntry) throw new Error("The PAYE glossary term is missing");
    expect(payeGlossaryEntry.definition).toContain("GHS 7,056");
    expect(payeGlossaryEntry.definition).toContain("GHS 600,000");
    expect(payeGlossaryEntry.definition).not.toContain("2025 bands");
  });

  it("keeps the retirement tax example aligned with GRA pension treatment and PAYE", () => {
    const retirementQuiz = LESSON_QUIZZES["mod06-retirement-04"];
    expect(retirementQuiz[1].options[retirementQuiz[1].correctIndex]).toContain("GHS 2,755.20/year");
    expect(retirementQuiz[1].options[retirementQuiz[1].correctIndex]).toContain("GHS 3,770.40/month");
    expect(retirementQuiz[1].explanation).toContain("GRA lists pension as exempt");
  });
});
