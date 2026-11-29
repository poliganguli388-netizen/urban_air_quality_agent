import type { HourlyPoint } from '../types/airQuality.ts';

export function getNextScrubIndex(
  currentIndex: number | null,
  length: number,
  key: string
): number | null | undefined {
  if (length <= 0) return undefined;

  switch (key) {
    case 'ArrowRight':
      return currentIndex === null ? 0 : Math.min(length - 1, currentIndex + 1);
    case 'ArrowLeft':
      return currentIndex === null ? length - 1 : Math.max(0, currentIndex - 1);
    case 'Home':
      return 0;
    case 'End':
      return length - 1;
    case 'Escape':
      return null;
    default:
      return undefined;
  }
}

export function summarizeHourlyWindow(hourly: HourlyPoint[]): {
  lowestAqiHour: HourlyPoint | null;
  highestAqiHour: HourlyPoint | null;
  validSampleCount: number;
} {
  const valid = hourly.filter((pt): pt is HourlyPoint & { usAqi: number } =>
    Boolean(pt && typeof pt.usAqi === 'number' && Number.isFinite(pt.usAqi))
  );

  if (valid.length === 0) {
    return {
      lowestAqiHour: null,
      highestAqiHour: null,
      validSampleCount: 0,
    };
  }

  let lowest = valid[0];
  let highest = valid[0];
  for (const pt of valid) {
    if (pt.usAqi < lowest.usAqi) lowest = pt;
    if (pt.usAqi > highest.usAqi) highest = pt;
  }

  return {
    lowestAqiHour: lowest,
    highestAqiHour: highest,
    validSampleCount: valid.length,
  };
}
