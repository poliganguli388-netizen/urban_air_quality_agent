import { AlertTriangle } from 'lucide-react';
import type { TriggeredAirAlert } from '../types/airQuality';

export function QuotaExceededBanner() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
    >
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );
}

interface ActiveAlertBannerProps {
  alert: TriggeredAirAlert;
  onDismiss: () => void;
}

export function ActiveAlertBanner({ alert, onDismiss }: ActiveAlertBannerProps) {
  return (
    <div
      role="alert"
      className="px-4 py-3 text-xs bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/50 text-amber-950 dark:text-amber-200 rounded-2xl flex items-start justify-between gap-4 shadow-xs animate-aura-enter"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle
          aria-hidden="true"
          className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
        />
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold">
            {alert.isTest ? 'Test Alert · ' : 'Air Quality Threshold Alert · '}
            {alert.locationName} (
            {alert.usAqi !== null ? `US AQI ${Math.round(alert.usAqi)} — ` : ''}
            {alert.category})
          </p>
          <p className="text-amber-900/90 dark:text-amber-200/90">{alert.message}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="font-semibold underline cursor-pointer shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}

interface GeoNoticeBannerProps {
  message: string;
  onDismiss: () => void;
}

export function GeoNoticeBanner({ message, onDismiss }: GeoNoticeBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl flex items-center justify-between gap-4"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="font-semibold underline cursor-pointer shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}
