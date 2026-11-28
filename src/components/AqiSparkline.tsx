import { useId, useMemo, useState } from 'react';
import type { HourlyPoint } from '../types/airQuality';

interface AqiSparklineProps {
  previousHourly?: HourlyPoint[];
  hourly?: HourlyPoint[];
  currentAqi: number | null;
  observedAt: string;
  strokeStart: string;
  strokeEnd: string;
}

interface SparkPoint {
  time: string;
  aqi: number;
}

function formatShortHour(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      const m = iso.match(/T(\d{2}:\d{2})/);
      return m ? m[1] : '';
    }
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '';
  }
}

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (coords.length === 2) {
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} L ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length - 1; i++) {
    const midX = (coords[i].x + coords[i + 1].x) / 2;
    const midY = (coords[i].y + coords[i + 1].y) / 2;
    d += ` Q ${coords[i].x.toFixed(1)} ${coords[i].y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = coords[coords.length - 1];
  d += ` T ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function AqiSparkline({
  previousHourly,
  hourly,
  currentAqi,
  observedAt,
  strokeStart,
  strokeEnd,
}: AqiSparklineProps) {
  const gradId = useId();
  const areaId = useId();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const series = useMemo<SparkPoint[]>(() => {
    const prior = (previousHourly ?? [])
      .filter((p): p is HourlyPoint & { usAqi: number } => typeof p.usAqi === 'number' && !Number.isNaN(p.usAqi))
      .slice(-6)
      .map((p) => ({ time: p.time, aqi: Math.round(p.usAqi) }));

    if (prior.length > 0) {
      if (currentAqi !== null && !Number.isNaN(currentAqi)) {
        const currentHourKey = observedAt.slice(0, 13);
        const lastHourKey = prior[prior.length - 1].time.slice(0, 13);
        if (currentHourKey && lastHourKey === currentHourKey) {
          prior[prior.length - 1] = { time: observedAt, aqi: Math.round(currentAqi) };
        } else {
          prior.push({ time: observedAt, aqi: Math.round(currentAqi) });
        }
      }
      return prior;
    }

    // Fallback when historical lookback is unavailable
    const fallback = (hourly ?? [])
      .filter((p): p is HourlyPoint & { usAqi: number } => typeof p.usAqi === 'number' && !Number.isNaN(p.usAqi))
      .slice(0, 6)
      .map((p) => ({ time: p.time, aqi: Math.round(p.usAqi) }));

    return fallback;
  }, [previousHourly, hourly, currentAqi, observedAt]);

  const width = 72;
  const height = 26;
  const padX = 4;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = useMemo(() => {
    if (series.length === 0) return [];
    const values = series.map((s) => s.aqi);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;

    return series.map((pt, idx) => {
      const x =
        series.length === 1
          ? padX + innerW / 2
          : padX + (idx / (series.length - 1)) * innerW;
      const y =
        span === 0
          ? padY + innerH / 2
          : padY + (1 - (pt.aqi - min) / span) * innerH;
      return { x, y, pt };
    });
  }, [series, innerW, innerH]);

  const hasTrend = coords.length >= 2;
  const linePath = hasTrend ? buildSmoothPath(coords) : '';
  const areaPath = hasTrend
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - 1} L ${coords[0].x.toFixed(1)} ${height - 1} Z`
    : '';

  const firstVal = series[0]?.aqi ?? null;
  const lastVal = series[series.length - 1]?.aqi ?? null;
  const netDelta = firstVal !== null && lastVal !== null ? lastVal - firstVal : null;

  const activePoint =
    hoverIndex !== null && coords[hoverIndex] ? coords[hoverIndex] : null;

  const trendSummaryText = (() => {
    if (activePoint) {
      const hr = formatShortHour(activePoint.pt.time);
      return hr ? `${hr} · ${activePoint.pt.aqi}` : `AQI ${activePoint.pt.aqi}`;
    }
    if (!hasTrend || netDelta === null) return '6h —';
    if (netDelta === 0) return '6h steady';
    return `6h ${netDelta > 0 ? `+${netDelta}` : netDelta}`;
  })();

  const trendToneClass = (() => {
    if (activePoint) return 'text-slate-700 dark:text-slate-200';
    if (netDelta === null || !hasTrend) return 'text-slate-400 dark:text-slate-500';
    if (netDelta >= 5) return 'text-amber-600 dark:text-amber-400';
    if (netDelta <= -5) return 'text-emerald-600 dark:text-emerald-400';
    return 'text-slate-500 dark:text-slate-400';
  })();

  const ariaLabel = hasTrend
    ? `6-hour US AQI trend from ${firstVal} to ${lastVal}`
    : '6-hour US AQI trend unavailable';

  return (
    <div
      className="flex flex-col items-end shrink-0 select-none"
      onMouseLeave={() => setHoverIndex(null)}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="overflow-visible cursor-crosshair"
        onMouseMove={(e) => {
          if (coords.length < 2) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
          const ratio = rect.width > 0 ? relX / rect.width : 0;
          const idx = Math.min(
            coords.length - 1,
            Math.max(0, Math.round(ratio * (coords.length - 1)))
          );
          setHoverIndex(idx);
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={strokeStart} />
            <stop offset="100%" stopColor={strokeEnd} />
          </linearGradient>
          <linearGradient id={areaId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={strokeEnd} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeEnd} stopOpacity="0" />
          </linearGradient>
        </defs>

        {hasTrend ? (
          <>
            {/* Baseline reference from start of 6h window */}
            <line
              x1={padX}
              y1={coords[0].y}
              x2={width - padX}
              y2={coords[0].y}
              strokeWidth="0.9"
              strokeDasharray="2 2"
              className="stroke-slate-300/80 dark:stroke-white/15"
            />

            {/* Soft gradient area fill */}
            <path d={areaPath} fill={`url(#${areaId})`} />

            {/* 6-hour AQI curve */}
            <path
              d={linePath}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-aura-draw"
            />

            {/* Hover crosshair or current terminal node */}
            {activePoint ? (
              <>
                <line
                  x1={activePoint.x}
                  y1={2}
                  x2={activePoint.x}
                  y2={height - 2}
                  strokeWidth="1"
                  className="stroke-slate-400/70 dark:stroke-white/30"
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="2.8"
                  fill={strokeEnd}
                  className="stroke-white dark:stroke-[#121723]"
                  strokeWidth="1.4"
                />
              </>
            ) : (
              <circle
                cx={coords[coords.length - 1].x}
                cy={coords[coords.length - 1].y}
                r="2.5"
                fill={strokeEnd}
                className="stroke-white dark:stroke-[#121723]"
                strokeWidth="1.3"
              />
            )}
          </>
        ) : (
          <line
            x1={padX}
            y1={height / 2}
            x2={width - padX}
            y2={height / 2}
            strokeWidth="1.2"
            strokeDasharray="2 2.5"
            className="stroke-slate-300 dark:stroke-white/20"
          />
        )}
      </svg>

      <span
        className={`mt-0.5 text-[10px] font-mono tabular-nums font-semibold leading-none whitespace-nowrap transition-colors ${trendToneClass}`}
      >
        {trendSummaryText}
      </span>
    </div>
  );
}
