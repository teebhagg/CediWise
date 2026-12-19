import { RangeLinks } from "./range-links";
import { StatCard } from "@/components/dashboard/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchScamGameAnalytics, type ScamGameAnalytics } from "@/lib/actions/scam-game";

const LEVEL_NAMES: Record<number, string> = { 1: "Beginner", 2: "Catch On", 3: "Aware", 4: "Detect", 5: "Stay Woke" };

export default async function ScamGamePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const days = [7, 30, 90].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  let data: ScamGameAnalytics | null = null;
  let error: string | null = null;
  try {
    data = await fetchScamGameAnalytics(days);
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Could not load analytics";
  }
  const busiest = Math.max(1, ...(data?.daily.map((d) => d.runs) ?? []));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Real or Scam</h1>
          <p className="text-muted-foreground">How well players spot scams, over the last {days} days.</p>
        </div>
        <RangeLinks days={days} />
      </div>

      {!data ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            Analytics are unavailable: {error}. Check that the scam_game_runs migration has been applied.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Levels finished" value={data.totals.runs} description="Completed rounds of 10" />
            <StatCard title="Players" value={data.totals.players} description="Distinct accounts" />
            <StatCard title="Average score" value={`${data.totals.avg_score}/10`} description="Across all rounds" />
            <StatCard title="Pass rate" value={`${data.totals.pass_rate}%`} description="Rounds scoring 7 or more" />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>By level</CardTitle>
              <CardDescription>Where players progress and where they stall.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {data.levels.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rounds in this period.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      {["Level", "Rounds", "Players", "Avg score", "Pass rate", "Avg time"].map((h) => (
                        <th key={h} className="py-2 pr-4 font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {data.levels.map((row) => (
                      <tr key={row.level} className="border-b last:border-0">
                        <td className="py-2 pr-4 font-medium">{row.level}. {LEVEL_NAMES[row.level]}</td>
                        <td className="py-2 pr-4">{row.runs}</td>
                        <td className="py-2 pr-4">{row.players}</td>
                        <td className="py-2 pr-4">{row.avg_score}</td>
                        <td className="py-2 pr-4">{row.pass_rate}%</td>
                        <td className="py-2 pr-4">{row.avg_seconds}s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Most missed</CardTitle>
                <CardDescription>Scams or real messages people read wrongly.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.hardest.length === 0 ? <p className="text-sm text-muted-foreground">No answers yet.</p> : null}
                {data.hardest.map((q) => (
                  <div key={q.id} className="space-y-1">
                    <div className="flex justify-between gap-3 text-sm">
                      <span>{q.label ?? q.id} <span className="text-muted-foreground">({q.id})</span></span>
                      <span className="tabular-nums">{q.miss_rate}% of {q.answered}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${q.miss_rate}%` }} />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Rounds per day</CardTitle>
                <CardDescription>Ghana time. Days with no play are left out.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.daily.length === 0 ? <p className="text-sm text-muted-foreground">No rounds yet.</p> : null}
                {data.daily.slice(-14).map((d) => (
                  <div key={d.day} className="flex items-center gap-3 text-sm tabular-nums">
                    <span className="w-24 text-muted-foreground">{d.day}</span>
                    <div className="h-2 flex-1 rounded-full bg-muted">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(100 * d.runs) / busiest}%` }} />
                    </div>
                    <span className="w-8 text-right">{d.runs}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
