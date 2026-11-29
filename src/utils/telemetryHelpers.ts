import type { AirQualitySnapshot, HourlyPoint } from '../types/airQuality';

export interface PollutantRowSpec {
  key: keyof AirQualitySnapshot['pollutants'];
  symbol: string;
  name: string;
  whoGuide: number;
  unit: string;
  gradientClass: string;
  dotClass: string;
}

export const POLLUTANT_SPECS: PollutantRowSpec[] = [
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

export type PrimaryTrendKey = 'pm2_5' | 'ozone' | 'nitrogen_dioxide';

export interface PollutantTrend {
  direction: 'up' | 'down' | 'steady';
  delta: number;
  baselineLabel: string;
}

export function isPrimaryTrendKey(key: string): key is PrimaryTrendKey {
  return key === 'pm2_5' || key === 'ozone' || key === 'nitrogen_dioxide';
}

export function computePollutantTrend(
  snapshot: AirQualitySnapshot,
  key: PrimaryTrendKey
): PollutantTrend | null {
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

export function computeDominantPollutantDelta(snapshot: AirQualitySnapshot): number | null {
  const domKey = snapshot.dominantPollutant.key;
  if (!isPrimaryTrendKey(domKey)) return null;
  const currentVal = snapshot.pollutants[domKey];
  if (currentVal === null || !snapshot.previousHourly?.length) return null;

  for (let i = snapshot.previousHourly.length - 1; i >= 0; i--) {
    const prior = snapshot.previousHourly[i][domKey];
    if (prior !== null) {
      return Number((currentVal - prior).toFixed(1));
    }
  }
  return null;
}

export interface HeroDialTheme {
  color: string;
  orbPrimary: string;
  orbSecondary: string;
  gradStart: string;
  gradMid: string;
  gradEnd: string;
}

export function getHeroDialTheme(aqi: number | null): HeroDialTheme {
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

export interface AqiGradientStops {
  start: string;
  end: string;
  wash: string;
  iconColor: string;
}

export function getAqiGradientStops(aqi: number | null): AqiGradientStops {
  if (aqi === null) {
    return {
      start: '#94a3b8',
      end: '#64748b',
      wash: 'bg-slate-400/20 dark:bg-slate-500/15',
      iconColor: 'text-slate-400 dark:text-slate-500',
    };
  }
  if (aqi <= 50) {
    return {
      start: '#10b981',
      end: '#14b8a6',
      wash: 'bg-emerald-400/30 dark:bg-emerald-500/20',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (aqi <= 100) {
    return {
      start: '#fbbf24',
      end: '#f97316',
      wash: 'bg-amber-400/30 dark:bg-amber-500/20',
      iconColor: 'text-amber-600 dark:text-amber-400',
    };
  }
  if (aqi <= 150) {
    return {
      start: '#fb923c',
      end: '#f43f5e',
      wash: 'bg-orange-400/30 dark:bg-orange-500/20',
      iconColor: 'text-orange-600 dark:text-orange-400',
    };
  }
  if (aqi <= 200) {
    return {
      start: '#f43f5e',
      end: '#d946ef',
      wash: 'bg-rose-400/30 dark:bg-rose-500/20',
      iconColor: 'text-rose-600 dark:text-rose-400',
    };
  }
  return {
    start: '#d946ef',
    end: '#ef4444',
    wash: 'bg-fuchsia-400/30 dark:bg-fuchsia-500/20',
    iconColor: 'text-fuchsia-600 dark:text-fuchsia-400',
  };
}

export interface PollutantAccent {
  wash: string;
  badge: string;
  barGradient: string;
  guide: number;
}

export function getPollutantAccent(key: string): PollutantAccent {
  switch (key) {
    case 'pm2_5':
      return {
        wash: 'bg-amber-400/25 dark:bg-amber-500/15',
        badge: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
        barGradient: 'from-amber-400 via-orange-500 to-rose-500',
        guide: 15,
      };
    case 'ozone':
      return {
        wash: 'bg-cyan-400/25 dark:bg-cyan-500/15',
        badge: 'bg-gradient-to-br from-cyan-500 to-sky-600 text-white',
        barGradient: 'from-sky-400 via-cyan-500 to-indigo-500',
        guide: 100,
      };
    case 'nitrogen_dioxide':
      return {
        wash: 'bg-violet-400/25 dark:bg-violet-500/15',
        badge: 'bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white',
        barGradient: 'from-violet-400 via-purple-500 to-fuchsia-500',
        guide: 25,
      };
    case 'pm10':
      return {
        wash: 'bg-sky-400/25 dark:bg-sky-500/15',
        badge: 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white',
        barGradient: 'from-sky-400 via-blue-500 to-indigo-500',
        guide: 45,
      };
    default:
      return {
        wash: 'bg-teal-400/25 dark:bg-teal-500/15',
        badge: 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white',
        barGradient: 'from-teal-400 to-emerald-500',
        guide: 40,
      };
  }
}

export function getAqiRibbonGradient(aqi: number | null): string {
  if (aqi === null) return 'from-sky-400 via-cyan-400 to-teal-400';
  if (aqi <= 50) return 'from-emerald-400 via-teal-400 to-sky-400';
  if (aqi <= 100) return 'from-amber-400 via-orange-400 to-sky-400';
  if (aqi <= 150) return 'from-orange-400 via-rose-400 to-amber-400';
  return 'from-rose-500 via-fuchsia-500 to-orange-400';
}
