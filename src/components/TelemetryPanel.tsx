import { useId } from 'react';
import { ArrowDown, ArrowUp, Minus, RefreshCw } from 'lucide-react';
import { getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot, HourlyPoint } from '../types/airQuality';
import { D3AqiTrendChart } from './D3AqiTrendChart';

interface TelemetryPanelProps {
  snapshot: AirQualitySnapshot | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

interface PollutantRowSpec {
  key: keyof AirQualitySnapshot['pollutants'];
  symbol: string;
  name: string;
  whoGuide: number;
  unit: string;
  gradientClass: string;
  dotClass: string;
}

const POLLUTANT_SPECS: PollutantRowSpec[] = [
  {
    key: 'pm2_5',
    symbol: 'PM2.5',
    name: 'Fine Particulate Matter',
    whoGuide: 15,
    unit: 'µg/m³',
    gradientClass: 'from-amber-400 via-orange-500 to-rose-500',
    dotClass: 'bg-amber-400',
  },
  {
    key: 'pm10',
    symbol: 'PM10',
    name: 'Coarse Particulate Matter',
    whoGuide: 45,
    unit: 'µg/m³',
    gradientClass: 'from-sky-400 via-blue-500 to-indigo-500',
    dotClass: 'bg-sky-400',
  },
  {
    key: 'ozone',
    symbol: 'O₃',
    name: 'Ground-Level Ozone',
    whoGuide: 100,
    unit: 'µg/m³',
    gradientClass: 'from-cyan-400 via-sky-500 to-indigo-500',
    dotClass: 'bg-cyan-400',
  },
  {
    key: 'nitrogen_dioxide',
    symbol: 'NO₂',
    name: 'Nitrogen Dioxide',
    whoGuide: 25,
    unit: 'µg/m³',
    gradientClass: 'from-violet-400 via-purple-500 to-fuchsia-500',
    dotClass: 'bg-violet-400',
  },
  {
    key: 'carbon_monoxide',
    symbol: 'CO',
    name: 'Carbon Monoxide',
    whoGuide: 4000,
    unit: 'µg/m³',
    gradientClass: 'from-rose-400 via-red-500 to-orange-500',
    dotClass: 'bg-rose-400',
  },
  {
    key: 'sulphur_dioxide',
    symbol: 'SO₂',
    name: 'Sulfur Dioxide',
    whoGuide: 40,
    unit: 'µg/m³',
    gradientClass: 'from-teal-400 via-emerald-500 to-cyan-500',
    dotClass: 'bg-teal-400',
  },
];

type PrimaryTrendKey = 'pm2_5' | 'ozone' | 'nitrogen_dioxide';

const PRIMARY_TREND_KEYS = new Set<string>(['pm2_5', 'ozone', 'nitrogen_dioxide']);

function computePollutantTrend(
  snapshot: AirQualitySnapshot,
  key: PrimaryTrendKey
): {
  direction: 'up' | 'down' | 'steady';
  delta: number;
  baselineLabel: string;
} | null {
  const currentVal = snapshot.pollutants[key];
  if (currentVal === null || Number.isNaN(currentVal)) return null;

  const priorPoints: HourlyPoint[] = snapshot.previousHourly ?? [];
  let baselineVal: number | null = null;
  let baselineLabel = 'prior hr';

  for (let i = priorPoints.length - 1; i >= 0; i--) {
    const candidate = priorPoints[i][key];
    if (candidate !== null && !Number.isNaN(candidate)) {
      baselineVal = candidate;
      break;
    }
  }

  if (baselineVal === null && snapshot.hourly.length > 1) {
    const fallback = snapshot.hourly[1]?.[key] ?? snapshot.hourly[0]?.[key];
    if (fallback !== null && fallback !== undefined && !Number.isNaN(fallback)) {
      baselineVal = fallback;
      baselineLabel = 'hourly trend';
    }
  }

  if (baselineVal === null) return null;

  const delta = Number((currentVal - baselineVal).toFixed(1));
  const deadband = 0.2;
  const direction: 'up' | 'down' | 'steady' =
    delta > deadband ? 'up' : delta < -deadband ? 'down' : 'steady';

  return { direction, delta, baselineLabel };
}

function getHeroDialTheme(aqi: number | null): {
  color: string;
  orbPrimary: string;
  orbSecondary: string;
  gradStart: string;
  gradMid: string;
  gradEnd: string;
} {
  if (aqi === null) {
    return {
      color: '#38bdf8',
      orbPrimary: 'bg-sky-500/20',
      orbSecondary: 'bg-cyan-500/15',
      gradStart: '#38bdf8',
      gradMid: '#22d3ee',
      gradEnd: '#818cf8',
    };
  }
  if (aqi <= 50) {
    return {
      color: '#34d399',
      orbPrimary: 'bg-emerald-500/25',
      orbSecondary: 'bg-teal-400/20',
      gradStart: '#10b981',
      gradMid: '#2dd4bf',
      gradEnd: '#38bdf8',
    };
  }
  if (aqi <= 100) {
    return {
      color: '#fbbf24',
      orbPrimary: 'bg-amber-500/25',
      orbSecondary: 'bg-sky-500/15',
      gradStart: '#34d399',
      gradMid: '#fbbf24',
      gradEnd: '#fb923c',
    };
  }
  if (aqi <= 150) {
    return {
      color: '#fb923c',
      orbPrimary: 'bg-orange-500/25',
      orbSecondary: 'bg-amber-500/20',
      gradStart: '#fbbf24',
      gradMid: '#fb923c',
      gradEnd: '#fb7185',
    };
  }
  if (aqi <= 200) {
    return {
      color: '#fb7185',
      orbPrimary: 'bg-rose-500/25',
      orbSecondary: 'bg-fuchsia-500/20',
      gradStart: '#fb923c',
      gradMid: '#fb7185',
      gradEnd: '#e879f9',
    };
  }
  return {
    color: '#e879f9',
    orbPrimary: 'bg-fuchsia-500/25',
    orbSecondary: 'bg-rose-500/20',
    gradStart: '#fb7185',
    gradMid: '#e879f9',
    gradEnd: '#ef4444',
  };
}

export function TelemetryPanel({ snapshot, isLoading, error, onRefresh }: TelemetryPanelProps) {
  const gaugeGradId = useId();

  if (isLoading && !snapshot) {
    return (
      <div className="aura-card p-6 space-y-5 animate-pulse">
        <div className="h-40 bg-slate-900/90 dark:bg-white/[0.05] rounded-xl" />
        <div className="h-32 bg-slate-100 dark:bg-white/[0.04] rounded-xl" />
        <div className="space-y-3 pt-4 border-t border-slate-200/80 dark:border-white/[0.08]">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-7 bg-slate-100 dark:bg-white/[0.04] rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="aura-card border-rose-200 dark:border-rose-900/60 p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Telemetry Unavailable
        </h2>
        <p className="mt-1.5 text-sm text-rose-700 dark:text-rose-400">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 rounded-xl cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Sensor Fetch
        </button>
      </div>
    );
  }

  if (!snapshot) return null;

  const meta = getAqiMeta(snapshot.usAqi);
  const aqiPercent =
    snapshot.usAqi !== null ? Math.min(100, Math.max(2, (snapshot.usAqi / 350) * 100)) : 0;
  const dialRatio =
    snapshot.usAqi !== null ? Math.min(1, Math.max(0.03, snapshot.usAqi / 300)) : 0;
  const arcRadius = 44;
  const semiCircumference = Math.PI * arcRadius;
  const dialDashOffset = semiCircumference * (1 - dialRatio);
  const dialTheme = getHeroDialTheme(snapshot.usAqi);

  // Active glowing tip coordinates on semi-circle centered at (60, 58)
  const theta = Math.PI * (1 - dialRatio);
  const tipX = 60 + arcRadius * Math.cos(theta);
  const tipY = 58 - arcRadius * Math.sin(theta);

  const formattedTime = (() => {
    try {
      const d = new Date(snapshot.observedAt);
      if (Number.isNaN(d.getTime())) return snapshot.observedAt;
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return snapshot.observedAt;
    }
  })();

  return (
    <div className="aura-card overflow-hidden divide-y divide-slate-200/75 dark:divide-white/[0.08]">
      {/* Section 1: Calibrated Obsidian Instrument Readout */}
      <div className="relative overflow-hidden p-5 sm:p-6 bg-[#0F1523] dark:bg-[#0B0F1A] text-white">
        {/* Atmospheric glowing ambient orbs */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full blur-3xl animate-aura-float transition-colors duration-700 ${dialTheme.orbPrimary}`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-20 -left-12 w-48 h-48 rounded-full blur-3xl animate-aura-float-alt transition-colors duration-700 ${dialTheme.orbSecondary}`}
        />

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-white truncate">
              {snapshot.location.name}
              {snapshot.location.country ? `, ${snapshot.location.country}` : ''}
            </h1>
            <p className="mt-1 text-xs font-mono tabular-nums text-slate-400">
              <span>
                {Math.abs(snapshot.location.latitude).toFixed(2)}°
                {snapshot.location.latitude >= 0 ? 'N' : 'S'},{' '}
                {Math.abs(snapshot.location.longitude).toFixed(2)}°
                {snapshot.location.longitude >= 0 ? 'E' : 'W'}
              </span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
              <span>Observed {formattedTime}</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
              <span>
                {snapshot.source === 'open-meteo-live' ? 'Open-Meteo Live' : 'Scenario Simulation'}
              </span>
            </p>
          </div>
          {snapshot.source === 'open-meteo-live' && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              aria-label="Refresh telemetry"
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {/* Calibrated Semi-Circular AQI Instrument & Score */}
        <div className="relative mt-5 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono tabular-nums text-5xl font-bold tracking-tight text-white">
                {snapshot.usAqi ?? '—'}
              </span>
              <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
                US AQI
              </span>
            </div>
            <p className="mt-1.5 text-sm font-semibold" style={{ color: dialTheme.color }}>
              {meta.category}
            </p>
            {snapshot.europeanAqi !== null && (
              <p className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                EU EAQI: {snapshot.europeanAqi}
              </p>
            )}
          </div>

          <svg
            width="124"
            height="72"
            viewBox="0 0 120 72"
            aria-hidden="true"
            className="shrink-0"
          >
            <defs>
              <linearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={dialTheme.gradStart} />
                <stop offset="50%" stopColor={dialTheme.gradMid} />
                <stop offset="100%" stopColor={dialTheme.gradEnd} />
              </linearGradient>
            </defs>

            {/* Outer subtle concentric atmospheric arc */}
            <path
              d="M 8 58 A 52 52 0 0 1 112 58"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
              strokeDasharray="2 3"
            />

            {/* 19 calibrated radial tick marks along outer rim */}
            {Array.from({ length: 19 }).map((_, idx) => {
              const t = Math.PI * (1 - idx / 18);
              const x1 = 60 + 49 * Math.cos(t);
              const y1 = 58 - 49 * Math.sin(t);
              const x2 = 60 + (idx % 3 === 0 ? 53.5 : 51.5) * Math.cos(t);
              const y2 = 58 - (idx % 3 === 0 ? 53.5 : 51.5) * Math.sin(t);
              return (
                <line
                  key={idx}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={idx % 3 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)'}
                  strokeWidth={idx % 3 === 0 ? '1.3' : '1'}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Track background */}
            <path
              d="M 16 58 A 44 44 0 0 1 104 58"
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />

            {/* Multi-stop active gradient arc */}
            <path
              d="M 16 58 A 44 44 0 0 1 104 58"
              fill="none"
              stroke={`url(#${gaugeGradId})`}
              strokeWidth="7.5"
              strokeLinecap="round"
              strokeDasharray={semiCircumference}
              strokeDashoffset={dialDashOffset}
              className="transition-all duration-700 ease-out"
            />

            {/* Active glowing circular tip dot */}
            {snapshot.usAqi !== null && (
              <g className="transition-all duration-700 ease-out">
                <circle cx={tipX} cy={tipY} r="7" fill={dialTheme.color} fillOpacity="0.28" />
                <circle
                  cx={tipX}
                  cy={tipY}
                  r="3.2"
                  fill="#ffffff"
                  stroke={dialTheme.color}
                  strokeWidth="1.8"
                />
              </g>
            )}

            <text
              x="60"
              y="52"
              textAnchor="middle"
              className="fill-slate-400 text-[8.5px] font-mono tracking-wider"
            >
              EPA SCALE
            </text>
          </svg>
        </div>

        {/* 6-Tier EPA Scale Gauge */}
        <div className="relative mt-4">
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden flex">
            <div className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 w-[14.3%]" title="0–50 Good" />
            <div className="h-full bg-gradient-to-r from-amber-300 to-amber-400 w-[14.3%]" title="51–100 Moderate" />
            <div className="h-full bg-gradient-to-r from-orange-400 to-orange-500 w-[14.3%]" title="101–150 USG" />
            <div className="h-full bg-gradient-to-r from-rose-500 to-pink-500 w-[14.3%]" title="151–200 Unhealthy" />
            <div className="h-full bg-gradient-to-r from-fuchsia-500 to-purple-500 w-[28.5%]" title="201–300 Very Unhealthy" />
            <div className="h-full bg-gradient-to-r from-red-500 to-red-700 w-[14.3%]" title="301+ Hazardous" />
          </div>
          {snapshot.usAqi !== null && (
            <div className="relative h-2.5 mt-0.5">
              <div
                className="absolute -translate-x-1/2 top-0 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[6px] border-b-white transition-all duration-500 ease-out"
                style={{ left: `${aqiPercent}%` }}
              />
            </div>
          )}
          <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
            {meta.shortGuidance}
          </p>
        </div>

        {/* Dominant Pollutant & Weather Context Strip */}
        <div className="relative mt-4 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px]">Dominant</span>
            <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
              {snapshot.dominantPollutant.symbol}
              {snapshot.dominantPollutant.value !== null
                ? ` · ${snapshot.dominantPollutant.value.toFixed(1)}`
                : ''}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Temperature</span>
            <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
              {snapshot.weather.temperature !== null
                ? `${snapshot.weather.temperature.toFixed(1)} °C`
                : 'Unavailable'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Wind</span>
            <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
              {snapshot.weather.windSpeed !== null
                ? `${snapshot.weather.windSpeed.toFixed(1)} km/h`
                : 'Unavailable'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[11px]">Humidity · UV</span>
            <span className="font-mono tabular-nums font-semibold text-white mt-0.5 block">
              {snapshot.weather.humidity !== null ? `${snapshot.weather.humidity}%` : '—'}
              {' · '}
              {snapshot.pollutants.uv_index !== null
                ? `UV ${snapshot.pollutants.uv_index.toFixed(1)}`
                : 'UV —'}
            </span>
          </div>
        </div>
      </div>

      {/* Section 2: 24-Hour AQI Trend (D3 Line Chart) */}
      <D3AqiTrendChart hourly={snapshot.hourly} currentAqi={snapshot.usAqi} />

      {/* Section 3: Pollutant Breakdown Table */}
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
            const trend = PRIMARY_TREND_KEYS.has(spec.key)
              ? computePollutantTrend(snapshot, spec.key as PrimaryTrendKey)
              : null;

            return (
              <div key={spec.key} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${spec.dotClass}`} aria-hidden="true" />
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

                {/* Historical 1h Trend Indicator for PM2.5, O3, NO2 */}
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
                        <ArrowUp className="w-3 h-3 shrink-0" />
                      ) : trend.direction === 'down' ? (
                        <ArrowDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <Minus className="w-3 h-3 shrink-0" />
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
                      <span className="font-mono text-[11px] text-slate-400 ml-1">
                        {spec.unit}
                      </span>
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
    </div>
  );
}
