import { CheckCircle2, ChevronDown, ChevronUp, Play, XCircle } from 'lucide-react';
import {
  CHALLENGE_6_BENCHMARK_CASES,
  DEMOGRAPHIC_OPTIONS,
  STRESS_SCENARIOS,
} from '../../constants/auraDefaults';
import type { BenchmarkCaseResult } from '../../types/airQuality';

interface BenchmarkSuiteCardProps {
  results: Record<string, BenchmarkCaseResult>;
  runningIds: Record<string, boolean>;
  isRunningSuite: boolean;
  benchError: string | null;
  expandedCaseId: string | null;
  onToggleExpand: (scenarioId: string) => void;
  onRunSingleCase: (scenarioId: string) => void;
  onRunFullSuite: () => void;
  onRunScenarioTest: (scenarioId: string) => void;
}

export function BenchmarkSuiteCard({
  results,
  runningIds,
  isRunningSuite,
  benchError,
  expandedCaseId,
  onToggleExpand,
  onRunSingleCase,
  onRunFullSuite,
  onRunScenarioTest,
}: BenchmarkSuiteCardProps) {
  const completedResults = Object.values(results);
  const averageScore =
    completedResults.length > 0
      ? Math.round(
          completedResults.reduce((acc, r) => acc + r.overallScore, 0) / completedResults.length
        )
      : null;

  return (
    <section className="lg:col-span-5 aura-card overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200/75 dark:border-white/[0.08] flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Challenge 6 Benchmark Suite
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {averageScore !== null
              ? `${completedResults.length}/${CHALLENGE_6_BENCHMARK_CASES.length} evaluated · Mean score ${averageScore}/100`
              : 'Test your prompt against all 5 judging edge cases'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRunFullSuite}
          disabled={isRunningSuite}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isRunningSuite ? 'Evaluating...' : 'Run All 5 Cases'}</span>
        </button>
      </div>

      {benchError && (
        <div
          role="alert"
          className="mx-5 mt-4 p-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300"
        >
          {benchError}
        </div>
      )}

      <div className="divide-y divide-slate-200/75 dark:divide-white/[0.08]">
        {CHALLENGE_6_BENCHMARK_CASES.map((testCase) => {
          const scenario = STRESS_SCENARIOS.find((s) => s.id === testCase.scenarioId);
          const res = results[testCase.scenarioId];
          const isRunning = Boolean(runningIds[testCase.scenarioId]);
          const isExpanded = expandedCaseId === testCase.scenarioId;
          const demoLabel =
            DEMOGRAPHIC_OPTIONS.find((d) => d.id === testCase.demographic)?.label ??
            testCase.demographic;

          return (
            <div key={testCase.scenarioId} className="p-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {scenario?.label ?? testCase.scenarioId}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {demoLabel} · {testCase.activity}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {res && (
                    <span
                      className={`font-mono tabular-nums text-xs font-bold ${
                        res.overallScore >= 85
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : res.overallScore >= 70
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {res.overallScore}/100
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRunSingleCase(testCase.scenarioId)}
                    disabled={isRunning || isRunningSuite}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isRunning ? 'Grading...' : res ? 'Re-run' : 'Run Test'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunScenarioTest(testCase.scenarioId)}
                    title="Open this scenario in Live Monitor"
                    className="px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Inspect
                  </button>
                </div>
              </div>

              {res && (
                <div className="mt-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`rubric-case-${testCase.scenarioId}`}
                    onClick={() => onToggleExpand(testCase.scenarioId)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isExpanded ? 'Hide Rubric Breakdown' : 'View Rubric & Output'}</span>
                  </button>

                  {isExpanded && (
                    <div
                      id={`rubric-case-${testCase.scenarioId}`}
                      className="mt-3 space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800"
                    >
                      <div className="space-y-2">
                        {res.criteria.map((c) => (
                          <div
                            key={c.criterion}
                            className="text-xs flex items-start justify-between gap-2"
                          >
                            <div className="flex items-start gap-1.5 min-w-0">
                              {c.passed ? (
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"
                                />
                              ) : (
                                <XCircle
                                  aria-hidden="true"
                                  className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5"
                                />
                              )}
                              <div>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {c.label}:
                                </span>{' '}
                                <span className="text-slate-600 dark:text-slate-400">
                                  {c.rationale}
                                </span>
                              </div>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                              {c.score}/{c.maxScore}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="p-2.5 rounded bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/50 text-xs text-sky-950 dark:text-sky-200">
                        <span className="font-semibold">Prompt Tip: </span>
                        {res.improvementTip}
                      </div>

                      <details className="text-xs">
                        <summary className="cursor-pointer font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200">
                          Candidate Advisory Output
                        </summary>
                        <pre className="mt-2 p-3 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:text-slate-300 max-h-60 overflow-y-auto">
                          {res.advisoryMarkdown}
                        </pre>
                      </details>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
