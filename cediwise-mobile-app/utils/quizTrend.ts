export type QuizTrend = { direction: "higher" | "lower" | "same"; points: number };

export function getQuizTrend(previousScore: number, currentScore: number): QuizTrend {
  const points = Math.round((currentScore - previousScore) * 100);
  return { direction: points > 0 ? "higher" : points < 0 ? "lower" : "same", points: Math.abs(points) };
}
