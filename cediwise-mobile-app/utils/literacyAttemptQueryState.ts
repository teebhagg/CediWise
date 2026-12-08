type QueryResult<T> = {
  data: T | null;
  error: unknown | null;
};

export const QUIZ_COMPARISON_TIMEOUT_MS = 12_000;

export type QuizComparisonState = {
  loading: false;
  threshold: boolean;
  percentile: number | null;
  error: boolean;
};

export type PreviousAttemptState = {
  previousScore: number | null;
  status: "loaded" | "unavailable";
};

const unavailableComparison: QuizComparisonState = {
  loading: false,
  threshold: false,
  percentile: null,
  error: true,
};

const unavailableHistory: PreviousAttemptState = {
  previousScore: null,
  status: "unavailable",
};

export async function loadQuizComparisonState(
  request: (signal: AbortSignal) => PromiseLike<
    QueryResult<{ threshold_met: boolean; percentile: number | null }[]>
  >,
  timeoutMs = QUIZ_COMPARISON_TIMEOUT_MS,
): Promise<QuizComparisonState> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    const timedOut = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error("Quiz comparison request timed out."));
      }, timeoutMs);
    });
    const response = Promise.resolve().then(() => request(controller.signal));
    const { data, error } = await Promise.race([response, timedOut]);
    const result = data?.[0];

    if (error || !result) return unavailableComparison;

    return {
      loading: false,
      threshold: result.threshold_met,
      percentile: result.percentile,
      error: false,
    };
  } catch {
    return unavailableComparison;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function loadPreviousAttemptState(
  request: () => PromiseLike<QueryResult<{ score: unknown }[]>>,
): Promise<PreviousAttemptState> {
  try {
    const { data, error } = await request();
    if (error) return unavailableHistory;

    return {
      previousScore: data?.length ? Number(data[0].score) : null,
      status: "loaded",
    };
  } catch {
    return unavailableHistory;
  }
}
