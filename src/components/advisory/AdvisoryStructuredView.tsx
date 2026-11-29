import { AlertTriangle, Home, Navigation, ShieldAlert } from 'lucide-react';
import { getAqiMeta } from '../../constants/auraDefaults';
import type { AuraAdvisoryResponse } from '../../types/airQuality';

interface AdvisoryStructuredViewProps {
  advisory: AuraAdvisoryResponse;
  usAqi: number | null;
}

export function AdvisoryStructuredView({ advisory, usAqi }: AdvisoryStructuredViewProps) {
  const aqiMeta = getAqiMeta(usAqi);

  return (
    <div className="divide-y divide-slate-200/75 dark:divide-white/[0.08]">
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
            <AlertTriangle
              aria-hidden="true"
              className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
            />
            <div>
              <span className="font-semibold">Sensor Telemetry Notice: </span>
              {advisory.missingDataNotes.join(' ')}
            </div>
          </div>
        )}
      </div>

      <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs"
            >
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
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white flex items-center justify-center shrink-0 shadow-xs"
            >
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

      <div className="py-5">
        <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 mb-2.5">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0 shadow-xs"
          >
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

      <div className="pt-4">
        <p className="text-xs italic text-slate-500 dark:text-slate-400">{advisory.disclaimer}</p>
      </div>
    </div>
  );
}
