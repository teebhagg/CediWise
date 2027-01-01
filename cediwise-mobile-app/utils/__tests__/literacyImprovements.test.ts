import { getQuizTrend } from "@/utils/quizTrend";

describe("financial literacy improvements", () => {
  it("reports retake changes in percentage points, including ties", () => {
    expect(getQuizTrend(0.6, 0.8)).toEqual({ direction: "higher", points: 20 });
    expect(getQuizTrend(0.8, 0.6)).toEqual({ direction: "lower", points: 20 });
    expect(getQuizTrend(0.8, 0.8)).toEqual({ direction: "same", points: 0 });
  });
});
