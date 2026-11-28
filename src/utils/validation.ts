import type { DemographicProfile, HourlyPoint } from '../types/airQuality';

const ALLOWED_DEMOGRAPHICS: ReadonlySet<string> = new Set([
  'general',
  'children',
  'seniors',
  'asthma',
  'athlete',
]);

export function isValidDemographicProfile(val: unknown): val is DemographicProfile {
  return typeof val === 'string' && ALLOWED_DEMOGRAPHICS.has(val);
}

export function clampString(val: unknown, maxLength: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLength);
}

export function isFiniteInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

export function validateCoordinates(
  latInput: unknown,
  lonInput: unknown
): { lat: number; lon: number } | null {
  const lat = typeof latInput === 'string' ? Number(latInput) : latInput;
  const lon = typeof lonInput === 'string' ? Number(lonInput) : lonInput;
  if (!isFiniteInRange(lat, -90, 90) || !isFiniteInRange(lon, -180, 180)) {
    return null;
  }
  return { lat, lon };
}

/**
 * Ensures external URLs bound to <a href> or returned to clients use only http: or https: schemes,
 * blocking javascript:, data:, vbscript:, and malformed URIs.
 */
export function sanitizeExternalUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface SparklinePoint {
  time: string;
  aqi: number;
}

/**
 * Builds up to 7 hourly points spanning the trailing 6 hours ending at the current observation.
 * Falls back to the leading forecast hours if historical lookback data is unavailable.
 */
export function build6HourAqiSeries(params: {
  previousHourly?: HourlyPoint[];
  hourly?: HourlyPoint[];
  currentAqi: number | null;
  observedAt: string;
}): SparklinePoint[] {
  const { previousHourly, hourly, currentAqi, observedAt } = params;
  const prior = (previousHourly ?? [])
    .filter(
      (p): p is HourlyPoint & { usAqi: number } =>
        typeof p.usAqi === 'number' && Number.isFinite(p.usAqi)
    )
    .slice(-6)
    .map((p) => ({ time: p.time, aqi: Math.round(p.usAqi) }));

  if (prior.length > 0) {
    if (typeof currentAqi === 'number' && Number.isFinite(currentAqi)) {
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

  return (hourly ?? [])
    .filter(
      (p): p is HourlyPoint & { usAqi: number } =>
        typeof p.usAqi === 'number' && Number.isFinite(p.usAqi)
    )
    .slice(0, 6)
    .map((p) => ({ time: p.time, aqi: Math.round(p.usAqi) }));
}
