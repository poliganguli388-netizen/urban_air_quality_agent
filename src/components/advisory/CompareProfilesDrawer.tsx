import { DEMOGRAPHIC_OPTIONS } from '../../constants/auraDefaults';
import type { AuraAdvisoryResponse, DemographicProfile } from '../../types/airQuality';

interface CompareProfilesDrawerProps {
  demographic: DemographicProfile;
  advisory: AuraAdvisoryResponse;
  compareDemo: DemographicProfile;
  compareAdvisory: AuraAdvisoryResponse | null;
  isComparing: boolean;
  compareError: string | null;
  onRunCompare: (targetDemo: DemographicProfile) => void;
}

export function CompareProfilesDrawer({
  demographic,
  advisory,
  compareDemo,
  compareAdvisory,
  isComparing,
  compareError,
  onRunCompare,
}: CompareProfilesDrawerProps) {
  return (
    <div
      id="compare-profiles-drawer"
      className="px-5 sm:px-6 py-4 bg-slate-50/90 dark:bg-[#0B0F18] border-b border-slate-200/75 dark:border-white/[0.08] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Context Adherence Comparison (
          {DEMOGRAPHIC_OPTIONS.find((d) => d.id === demographic)?.label} vs.)
        </span>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Comparison profile selector">
          {DEMOGRAPHIC_OPTIONS.filter((o) => o.id !== demographic).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={compareDemo === opt.id}
              onClick={() => onRunCompare(opt.id)}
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
                <span className="font-semibold">Exercise:</span>{' '}
                {advisory.outdoorAdvisory.exerciseGuidance}
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Mask:</span>{' '}
                {advisory.outdoorAdvisory.maskRequirement}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/70 space-y-2">
              <p className="font-semibold text-sky-800 dark:text-sky-300">
                {DEMOGRAPHIC_OPTIONS.find((d) => d.id === compareDemo)?.label}
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Exercise:</span>{' '}
                {compareAdvisory.outdoorAdvisory.exerciseGuidance}
              </p>
              <p className="text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Mask:</span>{' '}
                {compareAdvisory.outdoorAdvisory.maskRequirement}
              </p>
            </div>
          </div>
        )
      )}
    </div>
  );
}
