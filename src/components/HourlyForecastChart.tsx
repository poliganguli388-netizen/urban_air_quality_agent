import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { HourlyPoint } from '../types/airQuality';

interface HourlyForecastChartProps {
  hourly: HourlyPoint[];
}

type OverlayMetric = 'ozone' | 'pm2_5' | 'nitrogen_dioxide';

export function HourlyForecastChart({ hourly }: HourlyForecastChartProps) {
  const areaGradId = useId();
  const lineGradId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [overlay, setOverlay] = useState<OverlayMetric>('ozone');

  const width = 560;
  const height = 180;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const geometry = useMemo(() => {
    if (!hourly || hourly.length === 0) return null;

    const aqiValues = hourly.map((h) => h.usAqi).filter((v): v is number => v !== null);
    const maxAqi = Math.max(100, ...aqiValues, 50);

    const overlayValues = hourly
      .map((h) => h[overlay])
      .filter((v): v is number => v !== null);
    const maxOverlay = Math.max(40, ...overlayValues);

    const xFor = (i: number) =>
      padL + (hourly.length > 1 ? (i / (hourly.length - 1)) * innerW : innerW / 2);
    const yAqi = (v: number) => padT + innerH - Math.min(1, v / maxAqi) * innerH;
    const yOverlay = (v: number) => padT + innerH - Math.min(1, v / maxOverlay) * innerH;

    const validAqiCoords: { x: number; y: number; pt: HourlyPoint; idx: number }[] = [];
    hourly.forEach((pt, i) => {
      if (pt.usAqi !== null) {
        validAqiCoords.push({ x: xFor(i), y: yAqi(pt.usAqi), pt, idx: i });
      }
    });

    const aqiPath = validAqiCoords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const aqiAreaPath =
      validAqiCoords.length >= 2
        ? `${aqiPath} L ${validAqiCoords[validAqiCoords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${validAqiCoords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
        : '';

    const overlayPath = hourly
      .map((pt, i) => {
        const val = pt[overlay];
        if (val === null) return '';
        return `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yOverlay(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');

    let bestCoord: (typeof validAqiCoords)[number] | null = null;
    let peakCoord: (typeof validAqiCoords)[number] | null = null;
    for (const c of validAqiCoords) {
      if (!bestCoord || (c.pt.usAqi ?? 9999) < (bestCoord.pt.usAqi ?? 9999)) bestCoord = c;
      if (!peakCoord || (c.pt.usAqi ?? -1) > (peakCoord.pt.usAqi ?? -1)) peakCoord = c;
    }

    return {
      maxAqi,
      xFor,
      yAqi,
      aqiPath,
      aqiAreaPath,
      overlayPath,
      bestCoord,
      peakCoord,
    };
  }, [hourly, overlay, innerW, innerH]);

  if (!hourly || hourly.length === 0 || !geometry) {
    return (
      <div className="aura-card p-5">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
          24-Hour Dispersion Forecast
        </h2>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Hourly forecast trajectory is unavailable for this station.
        </p>
      </div>
    );
  }

  const { maxAqi, xFor, yAqi, aqiPath, aqiAreaPath, overlayPath, bestCoord, peakCoord } = geometry;

  const formatHour = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const handleChartKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (hourly.length === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHoverIdx((prev) => (prev === null ? 0 : Math.min(hourly.length - 1, prev + 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHoverIdx((prev) => (prev === null ? hourly.length - 1 : Math.max(0, prev - 1)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHoverIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHoverIdx(hourly.length - 1);
    } else if (e.key === 'Escape') {
      setHoverIdx(null);
    }
  };

  const activeIdx = hoverIdx !== null ? hoverIdx : 0;
  const activePoint = hourly[activeIdx];
  const overlayLabel =
    overlay === 'ozone' ? 'O₃' : overlay === 'pm2_5' ? 'PM2.5' : 'NO₂';

  const overlayStrokeClass =
    overlay === 'ozone'
      ? 'stroke-cyan-500/85 dark:stroke-cyan-400/85'
      : overlay === 'pm2_5'
      ? 'stroke-amber-500/85 dark:stroke-amber-400/85'
      : 'stroke-violet-500/85 dark:stroke-violet-400/85';

  const overlayTextClass =
    overlay === 'ozone'
      ? 'text-cyan-700 dark:text-cyan-400'
      : overlay === 'pm2_5'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-violet-700 dark:text-violet-400';

  const overlayLegendBorder =
    overlay === 'ozone'
      ? 'border-cyan-500 dark:border-cyan-400'
      : overlay === 'pm2_5'
      ? 'border-amber-500 dark:border-amber-400'
      : 'border-violet-500 dark:border-violet-400';

  return (
    <div className="aura-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            24-Hour Dispersion & Peak Curve
          </h2>
          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {bestCoord && peakCoord
              ? `Best window ${formatHour(bestCoord.pt.time)} (AQI ${bestCoord.pt.usAqi}) · Peak ${formatHour(peakCoord.pt.time)} (AQI ${peakCoord.pt.usAqi})`
              : 'Hourly AQI trajectory'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Secondary pollutant curve"
          className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
        >
          {(
            [
              {
                id: 'ozone',
                label: 'O₃',
                activeClass:
                  'bg-gradient-to-r from-cyan-600 to-sky-600 text-white shadow-xs',
              },
              {
                id: 'pm2_5',
                label: 'PM2.5',
                activeClass:
                  'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs',
              },
              {
                id: 'nitrogen_dioxide',
                label: 'NO₂',
                activeClass:
                  'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-xs',
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={overlay === item.id}
              onClick={() => setOverlay(item.id)}
              className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                overlay === item.id
                  ? item.activeClass
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Crosshair Readout Strip */}
      <div
        aria-live="polite"
        className="aura-subcard mb-2 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums"
      >
        <span className="text-slate-600 dark:text-slate-300">
          {hoverIdx !== null ? `Probe ${formatHour(activePoint.time)}` : `Now ${formatHour(activePoint.time)}`}
        </span>
        <div className="flex items-center gap-4">
          <span className="text-sky-700 dark:text-sky-400 font-semibold">
            US AQI: {activePoint.usAqi ?? '—'}
          </span>
          <span className={`font-semibold ${overlayTextClass}`}>
            {overlayLabel}:{' '}
            {activePoint[overlay] !== null ? `${activePoint[overlay]?.toFixed(1)} µg/m³` : 'Unavailable'}
          </span>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          tabIndex={0}
          role="img"
          aria-label={`24-hour dispersion forecast chart for US AQI and ${overlayLabel}. Use left and right arrow keys to inspect each hour.`}
          className="w-full h-auto cursor-crosshair select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          onKeyDown={handleChartKeyDown}
          onBlur={() => setHoverIdx(null)}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.28} />
              <stop offset="65%" stopColor="#06b6d4" stopOpacity={0.08} />
              <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={lineGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0ea5e9" />
              <stop offset="50%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((frac, idx) => {
            const y = padT + innerH * (1 - frac);
            const val = Math.round(maxAqi * frac);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray="2 3"
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Area fill under US AQI curve */}
          {aqiAreaPath && (
            <path d={aqiAreaPath} fill={`url(#${areaGradId})`} />
          )}

          {/* Overlay secondary dashed line */}
          {overlayPath && (
            <path
              d={overlayPath}
              fill="none"
              className={overlayStrokeClass}
              strokeWidth="1.7"
              strokeDasharray="4 3"
            />
          )}

          {/* Primary US AQI gradient solid curve */}
          {aqiPath && (
            <path
              key={aqiPath.slice(0, 28)}
              d={aqiPath}
              fill="none"
              stroke={`url(#${lineGradId})`}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-aura-draw"
            />
          )}

          {/* Best & Peak highlight halos */}
          {bestCoord && (
            <g>
              <circle cx={bestCoord.x} cy={bestCoord.y} r="6.5" className="fill-emerald-500/20" />
              <circle
                cx={bestCoord.x}
                cy={bestCoord.y}
                r="3.2"
                className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-slate-900"
                strokeWidth="1.3"
              />
            </g>
          )}
          {peakCoord && (
            <g>
              <circle cx={peakCoord.x} cy={peakCoord.y} r="6.5" className="fill-amber-500/20" />
              <circle
                cx={peakCoord.x}
                cy={peakCoord.y}
                r="3.2"
                className="fill-amber-600 dark:fill-amber-400 stroke-white dark:stroke-slate-900"
                strokeWidth="1.3"
              />
            </g>
          )}

          {/* Crosshair guide */}
          {hoverIdx !== null && activePoint.usAqi !== null && (
            <g>
              <line
                x1={xFor(hoverIdx)}
                y1={padT}
                x2={xFor(hoverIdx)}
                y2={padT + innerH}
                className="stroke-sky-400/70 dark:stroke-sky-500/60"
                strokeWidth="1.2"
              />
              <circle
                cx={xFor(hoverIdx)}
                cy={yAqi(activePoint.usAqi)}
                r="7.5"
                className="fill-sky-500/25 dark:fill-sky-400/25"
              />
              <circle
                cx={xFor(hoverIdx)}
                cy={yAqi(activePoint.usAqi)}
                r="4"
                className="fill-sky-600 dark:fill-sky-400 stroke-white dark:stroke-slate-900"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* X-axis timestamps every 6h */}
          {hourly.map((pt, i) => {
            if (i % 6 !== 0 && i !== hourly.length - 1) return null;
            return (
              <text
                key={pt.time}
                x={xFor(i)}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
              >
                {formatHour(pt.time)}
              </text>
            );
          })}

          {/* Invisible hover columns for snappy probe */}
          {hourly.map((pt, i) => {
            const colW = innerW / hourly.length;
            return (
              <rect
                key={pt.time}
                x={xFor(i) - colW / 2}
                y={padT}
                width={colW}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 inline-block rounded-full" />
            US AQI (solid)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-3.5 h-0.5 border-t-2 border-dashed inline-block ${overlayLegendBorder}`} />
            {overlayLabel} µg/m³ (dashed)
          </span>
        </div>
        {bestCoord && peakCoord && (
          <span className="text-slate-600 dark:text-slate-300">
            Cleanest hour: {formatHour(bestCoord.pt.time)} · Avoid peak: {formatHour(peakCoord.pt.time)}
          </span>
        )}
      </div>
    </div>
  );
}
