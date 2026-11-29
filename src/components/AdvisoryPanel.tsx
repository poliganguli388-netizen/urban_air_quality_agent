import { useState } from 'react';
import { Check, Columns2, Copy } from 'lucide-react';
import { DEMOGRAPHIC_OPTIONS } from '../constants/auraDefaults';
import type {
  AirQualitySnapshot,
  AuraAdvisoryResponse,
  ChatMessage,
  DemographicProfile,
} from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';
import { formatClockTime } from '../utils/formatting';
import { getAqiRibbonGradient } from '../utils/telemetryHelpers';
import { AdvisoryStructuredView } from './advisory/AdvisoryStructuredView';
import { AuraChatSection } from './advisory/AuraChatSection';
import { CompareProfilesDrawer } from './advisory/CompareProfilesDrawer';
import { ProfileContextCard } from './advisory/ProfileContextCard';

interface AdvisoryPanelProps {
  snapshot: AirQualitySnapshot | null;
  demographic: DemographicProfile;
  onDemographicChange: (d: DemographicProfile) => void;
  activity: string;
  onActivityChange: (a: string) => void;
  onGenerateAdvisory: (overrideActivity?: string) => void;
  advisory: AuraAdvisoryResponse | null;
  isGenerating: boolean;
  advisoryError: string | null;
  chatMessages: ChatMessage[];
  onSendChat: (question: string) => void;
  isChatting: boolean;
  systemPrompt: string;
}

type OutputFormat = 'structured' | 'markdown' | 'json';

export function AdvisoryPanel({
  snapshot,
  demographic,
  onDemographicChange,
  activity,
  onActivityChange,
  onGenerateAdvisory,
  advisory,
  isGenerating,
  advisoryError,
  chatMessages,
  onSendChat,
  isChatting,
  systemPrompt,
}: AdvisoryPanelProps) {
  const [format, setFormat] = useState<OutputFormat>('structured');
  const [copied, setCopied] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareDemo, setCompareDemo] = useState<DemographicProfile>('asthma');
  const [compareAdvisory, setCompareAdvisory] = useState<AuraAdvisoryResponse | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const handleRunCompare = async (targetDemo: DemographicProfile) => {
    if (!snapshot) return;
    setCompareDemo(targetDemo);
    setIsComparing(true);
    setCompareError(null);
    try {
      const data = await fetchJson<AuraAdvisoryResponse>('/api/advisory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          airQuality: snapshot,
          demographic: targetDemo,
          activity,
          customSystemPrompt: systemPrompt,
        }),
      });
      setCompareAdvisory(data);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setIsComparing(false);
    }
  };

  const handleCopy = async () => {
    if (!advisory) return;
    const textToCopy =
      format === 'json' ? JSON.stringify(advisory, null, 2) : advisory.markdown;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access unavailable
    }
  };

  const ribbonGradient = getAqiRibbonGradient(snapshot?.usAqi ?? null);

  return (
    <div className="space-y-5">
      <ProfileContextCard
        demographic={demographic}
        onDemographicChange={onDemographicChange}
        activity={activity}
        onActivityChange={onActivityChange}
        onGenerateAdvisory={onGenerateAdvisory}
        isGenerating={isGenerating}
        hasSnapshot={Boolean(snapshot)}
      />

      <section className="aura-card overflow-hidden">
        <div className={`h-1 w-full bg-gradient-to-r transition-colors duration-500 ${ribbonGradient}`} />

        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Aura Environmental Health Advisory
            </h2>
            {advisory && (
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {DEMOGRAPHIC_OPTIONS.find((d) => d.id === demographic)?.label}
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{advisory.model}</span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{formatClockTime(advisory.generatedAt)}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Advisory output format"
              className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
            >
              {(
                [
                  { id: 'structured', label: 'Structured' },
                  { id: 'markdown', label: 'Markdown' },
                  { id: 'json', label: 'JSON' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={format === tab.id}
                  onClick={() => setFormat(tab.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    format === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {advisory && (
              <>
                <button
                  type="button"
                  aria-pressed={compareOpen}
                  aria-expanded={compareOpen}
                  aria-controls="compare-profiles-drawer"
                  onClick={() => {
                    const nextOpen = !compareOpen;
                    setCompareOpen(nextOpen);
                    if (nextOpen && !compareAdvisory) {
                      const defaultOther = demographic === 'asthma' ? 'athlete' : 'asthma';
                      void handleRunCompare(defaultOther);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    compareOpen
                      ? 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white border-transparent dark:from-sky-400 dark:to-cyan-400 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compare Profiles</span>
                </button>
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
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {compareOpen && advisory && (
          <CompareProfilesDrawer
            demographic={demographic}
            advisory={advisory}
            compareDemo={compareDemo}
            compareAdvisory={compareAdvisory}
            isComparing={isComparing}
            compareError={compareError}
            onRunCompare={(target) => void handleRunCompare(target)}
          />
        )}

        <div className="p-5 sm:p-6" aria-live="polite" aria-busy={isGenerating}>
          {advisoryError && (
            <div
              role="alert"
              className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-sm text-rose-800 dark:text-rose-300"
            >
              <p className="font-semibold">Advisory Generation Error</p>
              <p className="mt-1 text-xs">{advisoryError}</p>
            </div>
          )}

          {isGenerating && (
            <div className="space-y-5 animate-pulse">
              <div className="space-y-2">
                <div className="h-4 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-12 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="h-28 bg-slate-100 dark:bg-slate-800/70 rounded" />
                <div className="h-28 bg-slate-100 dark:bg-slate-800/70 rounded" />
              </div>
              <div className="h-20 bg-slate-100 dark:bg-slate-800/70 rounded" />
            </div>
          )}

          {!isGenerating && !advisoryError && !advisory && (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Select a city or scenario to generate Aura’s tailored air quality advisory.
            </div>
          )}

          {!isGenerating && advisory && format === 'structured' && (
            <AdvisoryStructuredView advisory={advisory} usAqi={snapshot?.usAqi ?? null} />
          )}

          {!isGenerating && advisory && format === 'markdown' && (
            <pre className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed overflow-x-auto">
              {advisory.markdown}
            </pre>
          )}

          {!isGenerating && advisory && format === 'json' && (
            <pre className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed overflow-x-auto">
              {JSON.stringify(advisory, null, 2)}
            </pre>
          )}
        </div>
      </section>

      <AuraChatSection
        chatMessages={chatMessages}
        onSendChat={onSendChat}
        isChatting={isChatting}
        hasSnapshot={Boolean(snapshot)}
      />
    </div>
  );
}
