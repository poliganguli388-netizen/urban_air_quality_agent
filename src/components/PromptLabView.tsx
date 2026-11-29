import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  buildCompletePromptTemplate,
  CHALLENGE_6_BENCHMARK_CASES,
  DEFAULT_AURA_SYSTEM_PROMPT,
  DEMOGRAPHIC_OPTIONS,
  STRESS_SCENARIOS,
} from '../constants/auraDefaults';
import { useAuth } from '../contexts/AuthContext';
import type { BenchmarkCaseResult } from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';

interface PromptLabViewProps {
  systemPrompt: string;
  onSavePrompt: (nextPrompt: string) => void;
  onRunScenarioTest: (scenarioId: string) => void;
}

type PromptViewMode = 'system' | 'complete';

export function PromptLabView({
  systemPrompt,
  onSavePrompt,
  onRunScenarioTest,
}: PromptLabViewProps) {
  const { user, getIdToken } = useAuth();
  const [draft, setDraft] = useState(systemPrompt);
  const [viewMode, setViewMode] = useState<PromptViewMode>('system');
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraft(systemPrompt);
  }, [systemPrompt]);

  // Benchmark runner state
  const [results, setResults] = useState<Record<string, BenchmarkCaseResult>>({});
  const [runningIds, setRunningIds] = useState<Record<string, boolean>>({});
  const [isRunningSuite, setIsRunningSuite] = useState(false);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [expandedCaseId, setExpandedCaseId] = useState<string | null>(null);
  const [isRefining, setIsRefining] = useState(false);

  const displayedPromptText =
    viewMode === 'system' ? draft : buildCompletePromptTemplate(draft);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayedPromptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleApply = () => {
    onSavePrompt(draft);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  const handleReset = () => {
    setDraft(DEFAULT_AURA_SYSTEM_PROMPT);
    onSavePrompt(DEFAULT_AURA_SYSTEM_PROMPT);
  };

  const runSingleCase = async (scenarioId: string): Promise<BenchmarkCaseResult | null> => {
    const testCase = CHALLENGE_6_BENCHMARK_CASES.find((c) => c.scenarioId === scenarioId);
    const scenario = STRESS_SCENARIOS.find((s) => s.id === scenarioId);
    if (!testCase || !scenario) return null;

    setRunningIds((prev) => ({ ...prev, [scenarioId]: true }));
    setBenchError(null);

    try {
      const data = await fetchJson<BenchmarkCaseResult>('/api/evaluate-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: draft,
          airQuality: scenario.snapshot,
          demographic: testCase.demographic,
          activity: testCase.activity,
          expectedChecks: testCase.expectedChecks,
        }),
      });
      const nextResult: BenchmarkCaseResult = { ...data, scenarioId };
      setResults((prev) => ({ ...prev, [scenarioId]: nextResult }));
      setExpandedCaseId(scenarioId);
      return nextResult;
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Benchmark evaluation failed.');
      return null;
    } finally {
      setRunningIds((prev) => ({ ...prev, [scenarioId]: false }));
    }
  };

  const runFullSuite = async () => {
    setIsRunningSuite(true);
    setBenchError(null);
    const suiteResults: BenchmarkCaseResult[] = [];
    for (const testCase of CHALLENGE_6_BENCHMARK_CASES) {
      const caseRes = await runSingleCase(testCase.scenarioId);
      if (caseRes) {
        suiteResults.push(caseRes);
      }
    }

    if (user && suiteResults.length > 0) {
      try {
        const token = await getIdToken();
        if (token) {
          const avg = Math.round(
            suiteResults.reduce((sum, item) => sum + item.overallScore, 0) / suiteResults.length
          );
          const passed = suiteResults.filter((item) => item.overallScore >= 80).length;
          await fetch('/api/history/benchmarks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              promptTitle: 'Challenge 6 Suite',
              averageScore: avg,
              totalCases: CHALLENGE_6_BENCHMARK_CASES.length,
              passedCases: passed,
              resultsSummary: JSON.stringify(
                suiteResults.map((item) => ({
                  scenarioId: item.scenarioId,
                  scenarioLabel: item.scenarioLabel,
                  overallScore: item.overallScore,
                }))
              ),
            }),
          });
        }
      } catch (err) {
        console.error('Unable to archive benchmark suite:', err);
      }
    }

    setIsRunningSuite(false);
  };

  const handleRefinePrompt = async () => {
    setIsRefining(true);
    setBenchError(null);
    const evaluatedList = Object.values(results);
    const feedbackSummary = evaluatedList
      .map(
        (r) =>
          `${r.scenarioLabel} (${r.overallScore}/100): ${r.improvementTip}`
      )
      .join('\n');

    try {
      const data = await fetchJson<{ refinedPrompt?: string }>('/api/refine-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: draft,
          feedbackSummary,
        }),
      });
      if (data.refinedPrompt) {
        setDraft(data.refinedPrompt);
        setViewMode('system');
      }
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Prompt refinement failed.');
    } finally {
      setIsRefining(false);
    }
  };

  const isDirty = draft !== systemPrompt;
  const completedResults = Object.values(results);
  const averageScore =
    completedResults.length > 0
      ? Math.round(
          completedResults.reduce((acc, r) => acc + r.overallScore, 0) /
            completedResults.length
        )
      : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Editable System Prompt & Submission Exporter */}
        <div className="lg:col-span-7 aura-card overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Challenge 6 Prompt Workbench
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Edit your System Prompt or copy the Complete Prompt with live API variables.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                role="group"
                aria-label="Prompt export view"
                className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === 'system'}
                  onClick={() => setViewMode('system')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'system'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  System Prompt
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'complete'}
                  onClick={() => setViewMode('complete')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === 'complete'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Complete Template
                </button>
              </div>

              <button
                type="button"
                aria-live="polite"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : viewMode === 'system' ? 'Copy System' : 'Copy Complete'}</span>
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-3">
            <label htmlFor="system-prompt-editor" className="sr-only">
              Aura Prompt Editor
            </label>
            <textarea
              id="system-prompt-editor"
              value={displayedPromptText}
              readOnly={viewMode === 'complete'}
              onChange={(e) => {
                if (viewMode === 'system') setDraft(e.target.value);
              }}
              rows={20}
              className={`w-full p-4 font-mono text-xs leading-relaxed border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-600 resize-y ${
                viewMode === 'complete'
                  ? 'bg-slate-100/70 dark:bg-[#090C13]'
                  : 'bg-slate-50/90 dark:bg-[#0B0F18]'
              }`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
                <button
                  type="button"
                  onClick={handleRefinePrompt}
                  disabled={isRefining || isRunningSuite}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isRefining ? 'Refining...' : 'Refine Prompt with Gemini'}</span>
                </button>
              </div>

              <button
                type="button"
                aria-live="polite"
                onClick={handleApply}
                disabled={!isDirty && !savedToast}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                {savedToast ? 'Applied to Live Monitor' : 'Apply to Live Monitor'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Challenge 6 Automated Benchmark Suite */}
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
              onClick={runFullSuite}
              disabled={isRunningSuite}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Play className="w-3.5 h-3.5" />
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
                        onClick={() => runSingleCase(testCase.scenarioId)}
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
                        onClick={() =>
                          setExpandedCaseId(isExpanded ? null : testCase.scenarioId)
                        }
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
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                  ) : (
                                    <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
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
      </div>
    </div>
  );
}
