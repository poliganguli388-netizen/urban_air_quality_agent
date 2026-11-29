import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { AirQualitySnapshot } from '../../types/airQuality';
import {
  computePollutantTrend,
  isPrimaryTrendKey,
  POLLUTANT_SPECS,
} from '../../utils/telemetryHelpers';

interface PollutantTelemetryListProps {
  snapshot: AirQualitySnapshot;
}

export function PollutantTelemetryList({ snapshot }: PollutantTelemetryListProps) {
  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
          Pollutant Telemetry
        </h2>
        <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
          1h trend · vs. WHO guide
        </span>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
        {POLLUTANT_SPECS.map((spec) => {
          const val = snapshot.pollutants[spec.key];
          const isDominant = snapshot.dominantPollutant.key === spec.key;
          const ratio = val !== null ? Math.min(100, (val / (spec.whoGuide * 2.5)) * 100) : 0;
          const exceedsWho = val !== null && val > spec.whoGuide;
          const trend = isPrimaryTrendKey(spec.key)
            ? computePollutantTrend(snapshot, spec.key)
            : null;

          return (
            <div key={spec.key} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${spec.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 w-12 shrink-0">
                    {spec.symbol}
                  </span>
                  <span className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {spec.name}
                  </span>
                  {isDominant && (
                    <span className="text-[11px] font-mono font-semibold text-sky-700 dark:text-sky-400 shrink-0">
                      · Primary
                    </span>
                  )}
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
                  {val !== null && (
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ease-out ${
                        exceedsWho ? 'from-amber-400 via-orange-500 to-rose-500' : spec.gradientClass
                      }`}
                      style={{ width: `${Math.max(3, ratio)}%` }}
                    />
                  )}
                </div>
              </div>

              <div className="w-16 text-right shrink-0">
                {trend && (
                  <span
                    title={`${
                      trend.direction === 'up'
                        ? `Rising +${trend.delta.toFixed(1)}`
                        : trend.direction === 'down'
                        ? `Falling ${trend.delta.toFixed(1)}`
                        : 'Steady'
                    } µg/m³ vs ${trend.baselineLabel}`}
                    aria-label={`${spec.symbol} ${
                      trend.direction === 'up'
                        ? 'rising'
                        : trend.direction === 'down'
                        ? 'falling'
                        : 'steady'
                    } by ${Math.abs(trend.delta).toFixed(1)} micrograms per cubic meter`}
                    className={`inline-flex items-center justify-end gap-0.5 font-mono tabular-nums text-[11px] font-semibold ${
                      trend.direction === 'up'
                        ? 'text-amber-600 dark:text-amber-400'
                        : trend.direction === 'down'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {trend.direction === 'up' ? (
                      <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : trend.direction === 'down' ? (
                      <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <Minus className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {trend.delta > 0 ? `+${trend.delta.toFixed(1)}` : trend.delta.toFixed(1)}
                    </span>
                  </span>
                )}
              </div>

              <div className="text-right shrink-0 w-24">
                {val !== null ? (
                  <>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {val.toFixed(1)}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 ml-1">{spec.unit}</span>
                  </>
                ) : (
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                    Unavailable
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
