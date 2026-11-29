import { useId } from 'react';
import { RefreshCw } from 'lucide-react';
import { getAqiMeta } from '../../constants/auraDefaults';
import type { AirQualitySnapshot } from '../../types/airQuality';
import { formatClockTime, formatCoordinates } from '../../utils/formatting';
import { getHeroDialTheme } from '../../utils/telemetryHelpers';

interface AqiHeroInstrumentProps {
  snapshot: AirQualitySnapshot;
  isLoading: boolean;
  onRefresh: () => void;
}

export function AqiHeroInstrument({ snapshot, isLoading, onRefresh }: AqiHeroInstrumentProps) {
  const gaugeGradId = useId();

  const meta = getAqiMeta(snapshot.usAqi);
  const aqiPercent =
    snapshot.usAqi !== null ? Math.min(100, Math.max(2, (snapshot.usAqi / 350) * 100)) : 0;
  const dialRatio =
    snapshot.usAqi !== null ? Math.min(1, Math.max(0.03, snapshot.usAqi / 300)) : 0;
  const arcRadius = 44;
  const semiCircumference = Math.PI * arcRadius;
  const dialDashOffset = semiCircumference * (1 - dialRatio);
  const dialTheme = getHeroDialTheme(snapshot.usAqi);

  const theta = Math.PI * (1 - dialRatio);
  const tipX = 60 + arcRadius * Math.cos(theta);
  const tipY = 58 - arcRadius * Math.sin(theta);

  const formattedTime = formatClockTime(snapshot.observedAt);

  return (
    <div className="relative overflow-hidden p-5 sm:p-6 bg-[#0F1523] dark:bg-[#0B0F1A] text-white">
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
            <span>{formatCoordinates(snapshot.location.latitude, snapshot.location.longitude)}</span>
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
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>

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

        <svg width="124" height="72" viewBox="0 0 120 72" aria-hidden="true" className="shrink-0">
          <defs>
            <linearGradient id={gaugeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={dialTheme.gradStart} />
              <stop offset="50%" stopColor={dialTheme.gradMid} />
              <stop offset="100%" stopColor={dialTheme.gradEnd} />
            </linearGradient>
          </defs>

          <path
            d="M 8 58 A 52 52 0 0 1 112 58"
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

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

          <path
            d="M 16 58 A 44 44 0 0 1 104 58"
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="7.5"
            strokeLinecap="round"
          />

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
        <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">{meta.shortGuidance}</p>
      </div>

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
  );
}
