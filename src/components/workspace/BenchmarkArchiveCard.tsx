export interface BenchmarkRunRow {
  id: number;
  promptTitle: string;
  averageScore: number;
  totalCases: number;
  passedCases: number;
  resultsSummary: string;
  createdAt: string;
}

interface BenchmarkArchiveCardProps {
  benchmarkRuns: BenchmarkRunRow[];
}

export function BenchmarkArchiveCard({ benchmarkRuns }: BenchmarkArchiveCardProps) {
  return (
    <div className="aura-card p-5 space-y-3">
      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
        Challenge 6 Benchmark Run Archive ({benchmarkRuns.length})
      </h3>
      {benchmarkRuns.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">
          Run the 5-case Challenge 6 benchmark suite in Prompt Lab while signed in to persist score history here.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {benchmarkRuns.map((run) => (
            <li key={run.id} className="py-2.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {run.promptTitle}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {run.passedCases}/{run.totalCases} scenarios passed ·{' '}
                  {new Date(run.createdAt).toLocaleString()}
                </div>
              </div>
              <div className="text-sm font-mono font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {run.averageScore}/100
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
