import type { AlertThresholdLevel } from '../types/airQuality.ts';

export const ALERT_PREFS_STORAGE_KEY = 'aura_alert_prefs_v1';

export interface AmbientBackgroundTheme {
  wash: string;
  orbTop: string;
  orbBottom: string;
}

export function getAmbientBackgroundTheme(aqi: number | null | undefined): AmbientBackgroundTheme {
  if (aqi === null || aqi === undefined || Number.isNaN(aqi)) {
    return {
      wash: 'from-sky-400/18 via-cyan-300/8 to-transparent dark:from-sky-500/15 dark:via-indigo-500/8 dark:to-transparent',
      orbTop: 'bg-sky-400/20 dark:bg-sky-500/15',
      orbBottom: 'bg-indigo-400/15 dark:bg-cyan-500/12',
    };
  }
  if (aqi <= 50) {
    return {
      wash: 'from-emerald-400/18 via-teal-300/10 to-transparent dark:from-emerald-500/16 dark:via-teal-500/8 dark:to-transparent',
      orbTop: 'bg-emerald-400/22 dark:bg-emerald-500/16',
      orbBottom: 'bg-sky-400/18 dark:bg-cyan-500/12',
    };
  }
  if (aqi <= 100) {
    return {
      wash: 'from-amber-400/18 via-sky-300/8 to-transparent dark:from-amber-500/15 dark:via-sky-500/7 dark:to-transparent',
      orbTop: 'bg-amber-400/22 dark:bg-amber-500/16',
      orbBottom: 'bg-sky-400/16 dark:bg-indigo-500/12',
    };
  }
  if (aqi <= 150) {
    return {
      wash: 'from-orange-400/20 via-amber-300/10 to-transparent dark:from-orange-500/18 dark:via-amber-500/8 dark:to-transparent',
      orbTop: 'bg-orange-400/22 dark:bg-orange-500/16',
      orbBottom: 'bg-amber-400/18 dark:bg-rose-500/12',
    };
  }
  return {
    wash: 'from-rose-500/20 via-fuchsia-400/10 to-transparent dark:from-rose-500/18 dark:via-fuchsia-500/10 dark:to-transparent',
    orbTop: 'bg-rose-400/22 dark:bg-rose-500/16',
    orbBottom: 'bg-fuchsia-400/18 dark:bg-purple-500/14',
  };
}

export function parseStoredAlertPrefs(raw: string | null): {
  enabled: boolean;
  threshold: AlertThresholdLevel;
} {
  if (!raw) return { enabled: false, threshold: 'below-moderate' };
  try {
    const parsed = JSON.parse(raw) as { enabled?: unknown; threshold?: unknown };
    return {
      enabled: Boolean(parsed.enabled),
      threshold:
        parsed.threshold === 'below-good' || parsed.threshold === 'below-moderate'
          ? parsed.threshold
          : 'below-moderate',
    };
  } catch {
    return { enabled: false, threshold: 'below-moderate' };
  }
}

export function readStoredAlertPrefs(): { enabled: boolean; threshold: AlertThresholdLevel } {
  try {
    return parseStoredAlertPrefs(localStorage.getItem(ALERT_PREFS_STORAGE_KEY));
  } catch {
    return { enabled: false, threshold: 'below-moderate' };
  }
}

export function writeStoredAlertPrefs(enabled: boolean, threshold: AlertThresholdLevel): void {
  try {
    localStorage.setItem(ALERT_PREFS_STORAGE_KEY, JSON.stringify({ enabled, threshold }));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
