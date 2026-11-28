import { useId, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import * as d3 from 'd3';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { getAqiMeta } from '../constants/auraDefaults';
import type { HourlyPoint } from '../types/airQuality';

interface D3AqiTrendChartProps {
  hourly: HourlyPoint[];
  currentAqi: number | null;
}

interface ParsedTrendPoint {
  date: Date;
  timeIso: string;
  usAqi: number | null;
}

export function D3AqiTrendChart({ hourly, currentAqi }: D3AqiTrendChartProps) {
  const areaGradId = useId();
  const lineGradId = useId();
  const crosshairGradId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 480;
  const height = 162;
  const margin = { top: 14, right: 16, bottom: 24, left: 34 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const parsedPoints = useMemo<ParsedTrendPoint[]>(() => {
    return hourly
      .map((pt) => {
        const date = new Date(pt.time);
        return {
          date,
          timeIso: pt.time,
          usAqi: pt.usAqi,
        };
      })
      .filter((pt) => !Number.isNaN(pt.date.getTime()));
  }, [hourly]);

  const validAqiPoints = useMemo(
    () => parsedPoints.filter((pt): pt is ParsedTrendPoint & { usAqi: number } => pt.usAqi !== null),
    [parsedPoints]
  );

  const chartModel = useMemo(() => {
    if (parsedPoints.length < 2 || validAqiPoints.length < 2) {
      return null;
    }

    const domainDates = d3.extent(parsedPoints, (d) => d.date) as [Date, Date];
    const maxObserved = d3.max(validAqiPoints, (d) => d.usAqi) ?? 100;
    const minObserved = d3.min(validAqiPoints, (d) => d.usAqi) ?? 0;
    const yMax = Math.max(115, Math.ceil((maxObserved + 15) / 25) * 25);

    const xScale = d3.scaleTime().domain(domainDates).range([0, innerW]);
    const yScale = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]);

    const lineGenerator = d3
      .line<ParsedTrendPoint>()
      .defined((d) => d.usAqi !== null)
      .x((d) => xScale(d.date))
      .y((d) => yScale(d.usAqi ?? 0))
      .curve(d3.curveMonotoneX);

    const areaGenerator = d3
      .area<ParsedTrendPoint>()
      .defined((d) => d.usAqi !== null)
      .x((d) => xScale(d.date))
      .y0(innerH)
      .y1((d) => yScale(d.usAqi ?? 0))
      .curve(d3.curveMonotoneX);

    const linePath = lineGenerator(parsedPoints) ?? '';
    const areaPath = areaGenerator(parsedPoints) ?? '';

    const yTicks = yScale.ticks(4);
    const xTicks = xScale.ticks(5);
    const bisectDate = d3.bisector<ParsedTrendPoint, Date>((d) => d.date).center;

    const firstValid = validAqiPoints[0];
    const lastValid = validAqiPoints[validAqiPoints.length - 1];
    const netDelta = Math.round(lastValid.usAqi - firstValid.usAqi);

    let peakPt = validAqiPoints[0];
    let cleanestPt = validAqiPoints[0];
    for (const pt of validAqiPoints) {
      if (pt.usAqi > peakPt.usAqi) peakPt = pt;
      if (pt.usAqi < cleanestPt.usAqi) cleanestPt = pt;
    }

    return {
      xScale,
      yScale,
      linePath,
      areaPath,
      yTicks,
      xTicks,
      bisectDate,
      yMax,
      minObserved,
      maxObserved,
      netDelta,
      peakPt,
      cleanestPt,
    };
  }, [parsedPoints, validAqiPoints, innerW, innerH]);

  const formatTimeLabel = (date: Date) =>
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

  if (!chartModel) {
    return (
      <div className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          24-Hour AQI Trend
        </h2>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          24-hour US AQI trajectory is unavailable for this station because hourly AQI readings are missing.
        </p>
      </div>
    );
  }

  const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
    const [pointerX] = d3.pointer(e);
    const hoveredDate = chartModel.xScale.invert(pointerX);
    const idx = chartModel.bisectDate(parsedPoints, hoveredDate);
    setHoverIdx(Math.max(0, Math.min(parsedPoints.length - 1, idx)));
  };

  const handleChartKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (parsedPoints.length === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHoverIdx((prev) => (prev === null ? 0 : Math.min(parsedPoints.length - 1, prev + 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHoverIdx((prev) => (prev === null ? parsedPoints.length - 1 : Math.max(0, prev - 1)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHoverIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHoverIdx(parsedPoints.length - 1);
    } else if (e.key === 'Escape') {
      setHoverIdx(null);
    }
  };

  const activePoint =
    hoverIdx !== null ? parsedPoints[hoverIdx] : parsedPoints[0];
  const activeMeta = getAqiMeta(activePoint?.usAqi ?? null);

  const deltaFromNow =
    currentAqi !== null && activePoint?.usAqi !== null
      ? Math.round(activePoint.usAqi - currentAqi)
      : null;

  const patternStatus: 'improving' | 'deteriorating' | 'steady' =
    chartModel.netDelta <= -5
      ? 'improving'
      : chartModel.netDelta >= 5
      ? 'deteriorating'
      : 'steady';

  const lineStops =
    patternStatus === 'improving'
      ? ['#f59e0b', '#38bdf8', '#10b981']
      : patternStatus === 'deteriorating'
      ? ['#10b981', '#38bdf8', '#f59e0b']
      : ['#0ea5e9', '#06b6d4', '#10b981'];

  const gradientStopColor =
    patternStatus === 'improving'
      ? '#10b981'
      : patternStatus === 'deteriorating'
      ? '#f59e0b'
      : '#0ea5e9';

  return (
    <div className="p-5 sm:p-6 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            24-Hour AQI Trend
          </h2>
          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            Range {Math.round(chartModel.minObserved)}–{Math.round(chartModel.maxObserved)} US AQI
            <span aria-hidden="true" className="mx-1.5">·</span>
            Peak {formatTimeLabel(chartModel.peakPt.date)}
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold ${
            patternStatus === 'improving'
              ? 'text-emerald-600 dark:text-emerald-400'
              : patternStatus === 'deteriorating'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-sky-600 dark:text-sky-400'
          }`}
        >
          {patternStatus === 'improving' ? (
            <ArrowDown className="w-3.5 h-3.5 shrink-0" />
          ) : patternStatus === 'deteriorating' ? (
            <ArrowUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Minus className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {patternStatus === 'improving'
              ? `Improving (${chartModel.netDelta} AQI)`
              : patternStatus === 'deteriorating'
              ? `Deteriorating (+${chartModel.netDelta} AQI)`
              : `Steady (${chartModel.netDelta >= 0 ? `+${chartModel.netDelta}` : chartModel.netDelta} AQI)`}
          </span>
        </div>
      </div>

      {/* Interactive Crosshair HUD */}
      <div
        aria-live="polite"
        className="aura-subcard px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums"
      >
        <span className="text-slate-600 dark:text-slate-300">
          {hoverIdx !== null ? 'Selected' : 'Start'} {formatTimeLabel(activePoint.date)}
        </span>
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-900 dark:text-white">
            {activePoint.usAqi !== null ? `${Math.round(activePoint.usAqi)} US AQI` : 'Unavailable'}
          </span>
          <span className={activeMeta.textColor}>{activeMeta.category}</span>
          {deltaFromNow !== null && hoverIdx !== null && (
            <span className="text-slate-500 dark:text-slate-400">
              ({deltaFromNow >= 0 ? `+${deltaFromNow}` : deltaFromNow} vs now)
            </span>
          )}
        </div>
      </div>

      {/* D3 SVG Line Chart */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        tabIndex={0}
        role="img"
        aria-label="24-hour US AQI trend line chart. Use left and right arrow keys to inspect each hour."
        className="w-full h-auto cursor-crosshair select-none overflow-visible rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
        onKeyDown={handleChartKeyDown}
        onBlur={() => setHoverIdx(null)}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={gradientStopColor} stopOpacity={0.32} />
            <stop offset="65%" stopColor="#38bdf8" stopOpacity={0.1} />
            <stop offset="100%" stopColor={gradientStopColor} stopOpacity={0.01} />
          </linearGradient>
          <linearGradient id={lineGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={lineStops[0]} />
            <stop offset="50%" stopColor={lineStops[1]} />
            <stop offset="100%" stopColor={lineStops[2]} />
          </linearGradient>
          <linearGradient id={crosshairGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.1} />
            <stop offset="50%" stopColor="#0ea5e9" stopOpacity={0.7} />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.1} />
          </linearGradient>
        </defs>

        <g transform={`translate(${margin.left}, ${margin.top})`}>
          {/* Y-axis gridlines & labels */}
          {chartModel.yTicks.map((tick) => {
            const y = chartModel.yScale(tick);
            return (
              <g key={tick}>
                <line
                  x1={0}
                  y1={y}
                  x2={innerW}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray="2 3"
                />
                <text
                  x={-8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono tabular-nums"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* EPA Threshold Guidelines (50 Good, 100 Moderate) */}
          {chartModel.yMax >= 50 && (
            <g>
              <line
                x1={0}
                y1={chartModel.yScale(50)}
                x2={innerW}
                y2={chartModel.yScale(50)}
                className="stroke-emerald-500/45 dark:stroke-emerald-400/40"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <text
                x={innerW - 2}
                y={chartModel.yScale(50) - 3}
                textAnchor="end"
                className="fill-emerald-700/80 dark:fill-emerald-400/80 text-[8px] font-mono"
              >
                50 Good
              </text>
            </g>
          )}

          {chartModel.yMax >= 100 && (
            <g>
              <line
                x1={0}
                y1={chartModel.yScale(100)}
                x2={innerW}
                y2={chartModel.yScale(100)}
                className="stroke-amber-500/45 dark:stroke-amber-400/40"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <text
                x={innerW - 2}
                y={chartModel.yScale(100) - 3}
                textAnchor="end"
                className="fill-amber-700/80 dark:fill-amber-400/80 text-[8px] font-mono"
              >
                100 Mod
              </text>
            </g>
          )}

          {/* Vibrant area fill beneath D3 trend line */}
          {chartModel.areaPath && (
            <path d={chartModel.areaPath} fill={`url(#${areaGradId})`} />
          )}

          {/* Primary D3 smoothed gradient line with path draw animation */}
          {chartModel.linePath && (
            <path
              key={chartModel.linePath.slice(0, 32)}
              d={chartModel.linePath}
              fill="none"
              stroke={`url(#${lineGradId})`}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-aura-draw"
            />
          )}

          {/* Cleanest & Peak anchor points with dual-ring halos */}
          <g>
            <circle
              cx={chartModel.xScale(chartModel.cleanestPt.date)}
              cy={chartModel.yScale(chartModel.cleanestPt.usAqi)}
              r="6.5"
              className="fill-emerald-500/20 dark:fill-emerald-400/20"
            />
            <circle
              cx={chartModel.xScale(chartModel.cleanestPt.date)}
              cy={chartModel.yScale(chartModel.cleanestPt.usAqi)}
              r="3.2"
              className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-slate-900"
              strokeWidth="1.4"
            />
          </g>
          <g>
            <circle
              cx={chartModel.xScale(chartModel.peakPt.date)}
              cy={chartModel.yScale(chartModel.peakPt.usAqi)}
              r="6.5"
              className="fill-amber-500/20 dark:fill-amber-400/20"
            />
            <circle
              cx={chartModel.xScale(chartModel.peakPt.date)}
              cy={chartModel.yScale(chartModel.peakPt.usAqi)}
              r="3.2"
              className="fill-amber-600 dark:fill-amber-400 stroke-white dark:stroke-slate-900"
              strokeWidth="1.4"
            />
          </g>

          {/* Active hover gradient hairline & halo focal dot */}
          {hoverIdx !== null && activePoint && activePoint.usAqi !== null && (
            <g>
              <line
                x1={chartModel.xScale(activePoint.date)}
                y1={0}
                x2={chartModel.xScale(activePoint.date)}
                y2={innerH}
                stroke={`url(#${crosshairGradId})`}
                strokeWidth="1.5"
              />
              <circle
                cx={chartModel.xScale(activePoint.date)}
                cy={chartModel.yScale(activePoint.usAqi)}
                r="8"
                className="fill-sky-500/25 dark:fill-sky-400/25"
              />
              <circle
                cx={chartModel.xScale(activePoint.date)}
                cy={chartModel.yScale(activePoint.usAqi)}
                r="4.5"
                className="fill-sky-500 dark:fill-sky-400 stroke-white dark:stroke-slate-900"
                strokeWidth="1.8"
              />
            </g>
          )}

          {/* X-axis ticks */}
          {chartModel.xTicks.map((tickDate) => (
            <text
              key={tickDate.toISOString()}
              x={chartModel.xScale(tickDate)}
              y={innerH + 16}
              textAnchor="middle"
              className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono tabular-nums"
            >
              {formatTimeLabel(tickDate)}
            </text>
          ))}

          {/* Interactive overlay rect for D3 pointer bisection */}
          <rect
            x={0}
            y={0}
            width={innerW}
            height={innerH}
            fill="transparent"
            onMouseMove={handleMouseMove}
          />
        </g>
      </svg>
    </div>
  );
}
