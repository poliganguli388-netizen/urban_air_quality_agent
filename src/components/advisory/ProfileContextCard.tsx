import { UserCheck } from 'lucide-react';
import { ACTIVITY_PRESETS, DEMOGRAPHIC_OPTIONS } from '../../constants/auraDefaults';
import type { DemographicProfile } from '../../types/airQuality';

interface ProfileContextCardProps {
  demographic: DemographicProfile;
  onDemographicChange: (d: DemographicProfile) => void;
  activity: string;
  onActivityChange: (a: string) => void;
  onGenerateAdvisory: (overrideActivity?: string) => void;
  isGenerating: boolean;
  hasSnapshot: boolean;
}

export function ProfileContextCard({
  demographic,
  onDemographicChange,
  activity,
  onActivityChange,
  onGenerateAdvisory,
  isGenerating,
  hasSnapshot,
}: ProfileContextCardProps) {
  return (
    <section className="aura-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-xs"
          >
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

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Resident demographic profile">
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
          disabled={isGenerating || !hasSnapshot}
          className="h-10 px-5 text-xs font-semibold text-white bg-gradient-to-r from-sky-600 via-cyan-600 to-emerald-600 hover:from-sky-500 hover:via-cyan-500 hover:to-emerald-500 dark:from-sky-400 dark:via-cyan-400 dark:to-emerald-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          {isGenerating ? 'Analyzing Telemetry...' : 'Update Advisory'}
        </button>
      </form>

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
  );
}
