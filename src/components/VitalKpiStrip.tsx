import { useId } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BellOff,
  BellRing,
  Gauge,
  Minus,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot, AlertThresholdLevel } from '../types/airQuality';
import { evaluateThresholdBreach } from '../utils/airQualityAlerts';
import {
  computeDominantPollutantDelta,
  getAqiGradientStops,
  getPollutantAccent,
} from '../utils/telemetryHelpers';
import { AqiSparkline } from './AqiSparkline';

interface VitalKpiStripProps {
  snapshot: AirQualitySnapshot | null;
  alertsEnabled: boolean;
  alertThreshold: AlertThresholdLevel;
  onToggleAlerts: () => void;
}

export function VitalKpiStrip({
  snapshot,
  alertsEnabled,
  alertThreshold,
  onToggleAlerts,
}: VitalKpiStripProps) {
  const ringGradId = useId();

  if (!snapshot) {
    return (
      <div aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="aura-card h-28 p-5 animate-pulse" />
        ))}
      </div>
    );
  }

  const meta = getAqiMeta(snapshot.usAqi);
  const aqiTheme = getAqiGradientStops(snapshot.usAqi);
  const aqiRatio = snapshot.usAqi !== null ? Math.min(1, Math.max(0.04, snapshot.usAqi / 300)) : 0;
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - aqiRatio);

  const domAccent = getPollutantAccent(snapshot.dominantPollutant.key);
  const domVal = snapshot.dominantPollutant.value;
  const domSpectrumPct =
    domVal !== null ? Math.min(100, Math.max(10, (domVal / (domAccent.guide * 2.5)) * 100)) : 0;
  const domDelta = computeDominantPollutantDelta(snapshot);

  const alertEval = evaluateThresholdBreach(snapshot, alertThreshold);
  const cutoffAqi = alertThreshold === 'below-good' ? 50 : 100;
  const cutoffFillPct =
    snapshot.usAqi !== null
      ? Math.min(100, Math.max(8, (snapshot.usAqi / (cutoffAqi * 1.5)) * 100))
      : 0;
  const windDeg = snapshot.weather.windDirection ?? 0;

  return (
    <section
      aria-label="Environmental vital summary"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      <div
        style={{ animationDelay: '0ms' }}
        className="aura-card relative overflow-hidden p-5 flex items-center justify-between gap-3 animate-aura-enter"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-60 transition-colors duration-500 ${aqiTheme.wash}`}
        />

        <div className="relative min-w-0 flex-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
            Ambient Air Index
          </span>
          <div className="mt-1.5 flex items-center gap-2.5">
            <div className="flex items-baseline gap-1.5 shrink-0">
              <span className="font-mono tabular-nums text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {snapshot.usAqi ?? '—'}
              </span>
              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 whitespace-nowrap">
                US AQI
              </span>
            </div>
            <AqiSparkline
              previousHourly={snapshot.previousHourly}
              hourly={snapshot.hourly}
              currentAqi={snapshot.usAqi}
              observedAt={snapshot.observedAt}
              strokeStart={aqiTheme.start}
              strokeEnd={aqiTheme.end}
            />
          </div>
          <p className={`mt-1 text-xs font-semibold truncate ${meta.textColor}`}>
            {meta.category}
          </p>
        </div>

        <div className="relative shrink-0 w-14 h-14 flex items-center justify-center">
          <svg
            width="56"
            height="56"
            viewBox="0 0 64 64"
            aria-hidden="true"
            className="-rotate-90"
          >
            <defs>
              <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={aqiTheme.start} />
                <stop offset="100%" stopColor={aqiTheme.end} />
              </linearGradient>
            </defs>
            {Array.from({ length: 12 }).map((_, idx) => {
              const angle = (idx * 30 * Math.PI) / 180;
              return (
                <line
                  key={idx}
                  x1={32 + 27 * Math.cos(angle)}
                  y1={32 + 27 * Math.sin(angle)}
                  x2={32 + 30 * Math.cos(angle)}
                  y2={32 + 30 * Math.sin(angle)}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  className="stroke-slate-300/70 dark:stroke-white/15"
                />
              );
            })}
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              strokeWidth="4.5"
              className="stroke-slate-100 dark:stroke-white/[0.08]"
            />
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              strokeWidth="4.5"
              strokeLinecap="round"
              stroke={`url(#${ringGradId})`}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 ease-out"
            />
          </svg>
          <Gauge aria-hidden="true" className={`w-4 h-4 absolute ${aqiTheme.iconColor}`} />
        </div>
      </div>

      <div
        style={{ animationDelay: '60ms' }}
        className="aura-card relative overflow-hidden p-5 flex flex-col justify-between animate-aura-enter"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-60 transition-colors duration-500 ${domAccent.wash}`}
        />

        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tracking-tight shrink-0 shadow-xs ${domAccent.badge}`}
            >
              {snapshot.dominantPollutant.symbol}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
              Primary Driver
            </span>
          </div>
          {domDelta !== null && (
            <span
              className={`inline-flex items-center gap-0.5 font-mono tabular-nums text-xs font-semibold shrink-0 ${
                domDelta > 0.2
                  ? 'text-amber-600 dark:text-amber-400'
                  : domDelta < -0.2
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {domDelta > 0.2 ? (
                <ArrowUp aria-hidden="true" className="w-3 h-3" />
              ) : domDelta < -0.2 ? (
                <ArrowDown aria-hidden="true" className="w-3 h-3" />
              ) : (
                <Minus aria-hidden="true" className="w-3 h-3" />
              )}
              {domDelta > 0 ? `+${domDelta}` : domDelta}
            </span>
          )}
        </div>

        <div className="relative mt-1.5 flex items-baseline gap-2">
          <span className="font-mono tabular-nums text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {domVal !== null ? domVal.toFixed(1) : '—'}
          </span>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {snapshot.dominantPollutant.unit}
          </span>
        </div>

        <div className="relative mt-2 space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ease-out ${domAccent.barGradient}`}
              style={{ width: `${domSpectrumPct}%` }}
            />
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            {snapshot.dominantPollutant.label}
          </p>
        </div>
      </div>

      <div
        style={{ animationDelay: '120ms' }}
        className="aura-card relative overflow-hidden p-5 flex flex-col justify-between animate-aura-enter"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-60 bg-sky-400/25 dark:bg-sky-500/20"
        />

        <div className="relative flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Dispersion & Climate
          </span>
          <div
            title={
              snapshot.weather.windDirection !== null
                ? `Wind direction ${Math.round(windDeg)}°`
                : 'Wind vector'
            }
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500/15 to-cyan-500/20 dark:from-sky-400/15 dark:to-cyan-400/15 border border-sky-200/70 dark:border-sky-500/25 flex items-center justify-center shrink-0"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
              <circle
                cx="12"
                cy="12"
                r="9.5"
                fill="none"
                strokeWidth="1"
                strokeDasharray="1.5 2.5"
                className="stroke-sky-500/50 dark:stroke-sky-400/45"
              />
              <g
                style={{
                  transform: `rotate(${windDeg}deg)`,
                  transformOrigin: '12px 12px',
                  transition: 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <polygon
                  points="12,4 14.6,13.5 12,11.6 9.4,13.5"
                  className="fill-sky-600 dark:fill-sky-400"
                />
                <circle cx="12" cy="12" r="1.4" className="fill-cyan-500 dark:fill-cyan-300" />
              </g>
            </svg>
          </div>
        </div>

        <div className="relative mt-0.5 flex items-baseline gap-2">
          <span className="font-mono tabular-nums text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {snapshot.weather.windSpeed !== null ? `${snapshot.weather.windSpeed.toFixed(1)}` : '—'}
          </span>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">km/h wind</span>
        </div>

        <p className="relative mt-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span className="text-sky-700 dark:text-sky-300 font-semibold">
            {snapshot.weather.temperature !== null
              ? `${snapshot.weather.temperature.toFixed(1)} °C`
              : '— °C'}
          </span>
          <span aria-hidden="true" className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
          <span>
            {snapshot.weather.humidity !== null ? `${snapshot.weather.humidity}% RH` : '—% RH'}
          </span>
          <span aria-hidden="true" className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
          <span>
            {snapshot.pollutants.uv_index !== null
              ? `UV ${snapshot.pollutants.uv_index.toFixed(1)}`
              : 'UV —'}
          </span>
        </p>
      </div>

      <div
        style={{ animationDelay: '180ms' }}
        className="aura-card relative overflow-hidden p-5 flex flex-col justify-between animate-aura-enter"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-60 transition-colors duration-500 ${
            !alertsEnabled
              ? 'bg-slate-400/20 dark:bg-slate-500/15'
              : alertEval.breached
              ? 'bg-amber-400/30 dark:bg-amber-500/20'
              : 'bg-emerald-400/30 dark:bg-emerald-500/20'
          }`}
        />

        <div className="relative flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Threshold Watch
          </span>
          <button
            type="button"
            aria-pressed={alertsEnabled}
            onClick={onToggleAlerts}
            className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-600 dark:hover:text-sky-300 hover:underline cursor-pointer whitespace-nowrap"
          >
            {alertsEnabled ? 'Pause' : 'Enable'}
          </button>
        </div>

        <div className="relative mt-1.5 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              !alertsEnabled
                ? 'bg-slate-100 dark:bg-white/[0.06] text-slate-400'
                : alertEval.breached
                ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-xs'
                : 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs'
            }`}
          >
            {!alertsEnabled ? (
              <BellOff className="w-3.5 h-3.5" />
            ) : alertEval.breached ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
          </span>
          <span
            className={`text-sm font-semibold truncate ${
              !alertsEnabled
                ? 'text-slate-700 dark:text-slate-300'
                : alertEval.breached
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {!alertsEnabled
              ? 'Alerts Paused'
              : alertEval.breached
              ? 'Threshold Exceeded'
              : 'Within Threshold'}
          </span>
          {alertsEnabled && (
            <BellRing
              aria-hidden="true"
              className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 ml-auto shrink-0"
            />
          )}
        </div>

        <div className="relative mt-2 space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out bg-gradient-to-r ${
                !alertsEnabled
                  ? 'from-slate-400 to-slate-500'
                  : alertEval.breached
                  ? 'from-amber-400 via-orange-500 to-rose-500'
                  : 'from-emerald-400 to-teal-500'
              }`}
              style={{ width: `${cutoffFillPct}%` }}
            />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            Cutoff:{' '}
            {alertThreshold === 'below-good' ? 'AQI > 50 (Moderate+)' : 'AQI > 100 (Sensitive+)'}
          </p>
        </div>
      </div>
    </section>
  );
}
