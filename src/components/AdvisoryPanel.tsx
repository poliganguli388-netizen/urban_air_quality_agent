import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Columns2,
  Copy,
  Home,
  Navigation,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  ACTIVITY_PRESETS,
  DEMOGRAPHIC_OPTIONS,
  getAqiMeta,
} from '../constants/auraDefaults';
import type {
  AirQualitySnapshot,
  AuraAdvisoryResponse,
  ChatMessage,
  DemographicProfile,
} from '../types/airQuality';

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

function getAqiRibbonGradient(aqi: number | null): string {
  if (aqi === null) return 'from-sky-400 via-cyan-400 to-teal-400';
  if (aqi <= 50) return 'from-emerald-400 via-teal-400 to-sky-400';
  if (aqi <= 100) return 'from-amber-400 via-orange-400 to-sky-400';
  if (aqi <= 150) return 'from-orange-400 via-rose-400 to-amber-400';
  return 'from-rose-500 via-fuchsia-500 to-orange-400';
}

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
  const [chatInput, setChatInput] = useState('');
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
      const res = await fetch('/api/advisory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          airQuality: snapshot,
          demographic: targetDemo,
          activity,
          customSystemPrompt: systemPrompt,
        }),
      });
      const data = (await res.json()) as AuraAdvisoryResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Comparison failed');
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
      format === 'json'
        ? JSON.stringify(advisory, null, 2)
        : advisory.markdown;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || isChatting || !snapshot) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  const aqiMeta = getAqiMeta(snapshot?.usAqi ?? null);
  const ribbonGradient = getAqiRibbonGradient(snapshot?.usAqi ?? null);

  return (
    <div className="space-y-5">
      {/* Resident Context & Activity Configuration */}
      <section className="aura-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <UserCheck className="w-4 h-4" />
            </span>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Resident Profile & Activity Context
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Adapts exposure thresholds & mask guidance
          </span>
        </div>

        {/* Demographic Segmented Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {DEMOGRAPHIC_OPTIONS.map((opt) => {
            const active = demographic === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onDemographicChange(opt.id)}
                title={opt.description}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-sky-600 via-cyan-600 to-teal-600 text-white border-transparent dark:from-sky-400 dark:via-cyan-400 dark:to-emerald-400 dark:text-slate-950 shadow-xs'
                    : 'bg-slate-50/90 dark:bg-[#0B0F18] text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08] hover:border-sky-300 dark:hover:border-sky-500/40 hover:bg-sky-50/50 dark:hover:bg-sky-500/[0.08]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Activity Intent Input + Generate CTA */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onGenerateAdvisory();
          }}
          className="mt-4 flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="activity-intent" className="sr-only">
            Planned outdoor or indoor activity
          </label>
          <input
            id="activity-intent"
            type="text"
            value={activity}
            onChange={(e) => onActivityChange(e.target.value)}
            placeholder="Describe your plan (e.g., Morning 5km run, Bike commute, Opening windows)..."
            className="flex-1 h-10 px-3.5 text-sm bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={isGenerating || !snapshot}
            className="h-10 px-5 text-xs font-semibold text-white bg-gradient-to-r from-sky-600 via-cyan-600 to-emerald-600 hover:from-sky-500 hover:via-cyan-500 hover:to-emerald-500 dark:from-sky-400 dark:via-cyan-400 dark:to-emerald-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            {isGenerating ? 'Analyzing Telemetry...' : 'Update Advisory'}
          </button>
        </form>

        {/* Quick Activity Chips (Functional Buttons) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            Quick intent:
          </span>
          {ACTIVITY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                onActivityChange(preset);
                onGenerateAdvisory(preset);
              }}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-300 bg-slate-100/80 dark:bg-white/[0.05] hover:bg-sky-50 dark:hover:bg-sky-500/15 border border-transparent hover:border-sky-200 dark:hover:border-sky-500/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {preset}
            </button>
          ))}
        </div>
      </section>

      {/* Main Aura Advisory Output */}
      <section className="aura-card overflow-hidden">
        {/* Top AQI Spectrum Ribbon */}
        <div className={`h-1 w-full bg-gradient-to-r transition-colors duration-500 ${ribbonGradient}`} />

        {/* Output Header + Format Switcher */}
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
                <span>
                  {new Date(advisory.generatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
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
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>Compare Profiles</span>
                </button>
                <button
                  type="button"
                  aria-live="polite"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Optional Side-by-Side Context Adherence Comparison */}
        {compareOpen && advisory && (
          <div className="px-5 sm:px-6 py-4 bg-slate-50/90 dark:bg-[#0B0F18] border-b border-slate-200/75 dark:border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Context Adherence Comparison ({DEMOGRAPHIC_OPTIONS.find((d) => d.id === demographic)?.label} vs.)
              </span>
              <div className="flex flex-wrap gap-1">
                {DEMOGRAPHIC_OPTIONS.filter((o) => o.id !== demographic).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={compareDemo === opt.id}
                    onClick={() => void handleRunCompare(opt.id)}
                    disabled={isComparing}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      compareDemo === opt.id
                        ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500 dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {compareError && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                {compareError}
              </p>
            )}

            {isComparing ? (
              <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            ) : (
              compareAdvisory && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {DEMOGRAPHIC_OPTIONS.find((d) => d.id === demographic)?.label}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Exercise:</span> {advisory.outdoorAdvisory.exerciseGuidance}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Mask:</span> {advisory.outdoorAdvisory.maskRequirement}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/70 space-y-2">
                    <p className="font-semibold text-sky-800 dark:text-sky-300">
                      {DEMOGRAPHIC_OPTIONS.find((d) => d.id === compareDemo)?.label}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Exercise:</span> {compareAdvisory.outdoorAdvisory.exerciseGuidance}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Mask:</span> {compareAdvisory.outdoorAdvisory.maskRequirement}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Body Content */}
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
            <div className="divide-y divide-slate-200/75 dark:divide-white/[0.08]">
              {/* 1. Summary Section */}
              <div className="pb-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {advisory.summary.locationAndScore}
                  </h3>
                  <span className={`text-xs font-semibold ${aqiMeta.textColor}`}>
                    {advisory.summary.categoryName}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {advisory.summary.dominantPollutant}:
                  </span>{' '}
                  {advisory.summary.primaryRisk}
                </p>

                {advisory.missingDataNotes && advisory.missingDataNotes.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div>
                      <span className="font-semibold">Sensor Telemetry Notice: </span>
                      {advisory.missingDataNotes.join(' ')}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Outdoor & Commute + Indoor Air (2-Column Editorial Split) */}
              <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Navigation className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="font-display text-sm font-bold">Outdoor & Commute Advisory</h3>
                  </div>
                  <div className="space-y-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Exercise & Activity
                      </span>
                      <p className="mt-0.5">{advisory.outdoorAdvisory.exerciseGuidance}</p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Optimal Time Window
                      </span>
                      <p className="mt-0.5 font-mono text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                        {advisory.outdoorAdvisory.bestTimeWindow}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Commuting & Route
                      </span>
                      <p className="mt-0.5">{advisory.outdoorAdvisory.commutingTip}</p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Respirator / Mask Guidance
                      </span>
                      <p className="mt-0.5">{advisory.outdoorAdvisory.maskRequirement}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Home className="w-3.5 h-3.5" />
                    </span>
                    <h3 className="font-display text-sm font-bold">Indoor Air & Household Hacks</h3>
                  </div>
                  <div className="space-y-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Ventilation Strategy
                      </span>
                      <p className="mt-0.5">{advisory.indoorHacks.ventilationAdvice}</p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Ventilation Window
                      </span>
                      <p className="mt-0.5 font-mono text-xs text-indigo-700 dark:text-indigo-300 font-semibold">
                        {advisory.indoorHacks.ventilationWindow}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-200 block">
                        Filtration & Indoor Cleaning
                      </span>
                      <p className="mt-0.5">{advisory.indoorHacks.purificationAdvice}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Sensitive Group Alerts */}
              <div className="py-5">
                <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 mb-2.5">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </span>
                  <h3 className="font-display text-sm font-bold">Sensitive Group Alerts</h3>
                </div>
                <ul className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300 list-disc pl-5">
                  {advisory.sensitiveGroupAlerts.map((alert, i) => (
                    <li key={i}>{alert}</li>
                  ))}
                </ul>
              </div>

              {/* 4. Mandatory Medical Disclaimer */}
              <div className="pt-4">
                <p className="text-xs italic text-slate-500 dark:text-slate-400">
                  {advisory.disclaimer}
                </p>
              </div>
            </div>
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

      {/* Grounded Follow-Up Q&A */}
      <section className="aura-card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Ask Aura Follow-Up Questions
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Grounded in current station telemetry
          </span>
        </div>

        {chatMessages.length > 0 && (
          <div className="mb-4 space-y-3 max-h-80 overflow-y-auto pr-1">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3.5 rounded-xl text-sm leading-relaxed border ${
                  msg.role === 'user'
                    ? 'bg-slate-50/90 dark:bg-[#0B0F18] border-slate-200/80 dark:border-white/[0.08] text-slate-900 dark:text-slate-100 ml-8'
                    : 'bg-gradient-to-br from-sky-50/80 to-cyan-50/50 dark:from-sky-500/[0.1] dark:to-cyan-500/[0.06] border-sky-200/80 dark:border-sky-500/20 text-slate-800 dark:text-slate-200 mr-4'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                  <span>{msg.role === 'user' ? 'Resident' : 'Aura Advisor'}</span>
                  <span>
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleChatSubmit} className="flex gap-2.5">
          <label htmlFor="aura-followup" className="sr-only">
            Ask a follow-up air quality question
          </label>
          <input
            id="aura-followup"
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask about stroller walks, HEPA CADR sizing, cycling routes, or mask fit..."
            className="flex-1 h-10 px-3.5 text-sm bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={isChatting || !chatInput.trim() || !snapshot}
            className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 dark:from-sky-400 dark:to-cyan-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isChatting ? 'Sending...' : 'Ask Aura'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
