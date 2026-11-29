import { useEffect, useState } from 'react';
import {
  buildCompletePromptTemplate,
  CHALLENGE_6_BENCHMARK_CASES,
  DEFAULT_AURA_SYSTEM_PROMPT,
  STRESS_SCENARIOS,
} from '../constants/auraDefaults';
import { useAuth } from '../contexts/AuthContext';
import type { BenchmarkCaseResult } from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';
import { BenchmarkSuiteCard } from './promptLab/BenchmarkSuiteCard';
import { PromptEditorCard, type PromptViewMode } from './promptLab/PromptEditorCard';

interface PromptLabViewProps {
  systemPrompt: string;
  onSavePrompt: (nextPrompt: string) => void;
  onRunScenarioTest: (scenarioId: string) => void;
}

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
      // Clipboard blocked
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
          await fetchJson('/api/history/benchmarks', {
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
    const feedbackSummary = Object.values(results)
      .map((r) => `${r.scenarioLabel} (${r.overallScore}/100): ${r.improvementTip}`)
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

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <PromptEditorCard
          draft={draft}
          viewMode={viewMode}
          copied={copied}
          savedToast={savedToast}
          isDirty={draft !== systemPrompt}
          isRefining={isRefining}
          isRunningSuite={isRunningSuite}
          onDraftChange={setDraft}
          onViewModeChange={setViewMode}
          onCopy={() => void handleCopy()}
          onReset={handleReset}
          onRefine={() => void handleRefinePrompt()}
          onApply={handleApply}
        />

        <BenchmarkSuiteCard
          results={results}
          runningIds={runningIds}
          isRunningSuite={isRunningSuite}
          benchError={benchError}
          expandedCaseId={expandedCaseId}
          onToggleExpand={(id) => setExpandedCaseId((prev) => (prev === id ? null : id))}
          onRunSingleCase={(id) => void runSingleCase(id)}
          onRunFullSuite={() => void runFullSuite()}
          onRunScenarioTest={onRunScenarioTest}
        />
      </div>
    </div>
  );
}
