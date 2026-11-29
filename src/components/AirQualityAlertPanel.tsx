import { Bell, BellOff, BellRing } from 'lucide-react';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  TriggeredAirAlert,
} from '../types/airQuality';
import { evaluateThresholdBreach } from '../utils/airQualityAlerts';
import { formatClockTime } from '../utils/formatting';

interface AirQualityAlertPanelProps {
  snapshot: AirQualitySnapshot | null;
  alertsEnabled: boolean;
  alertThreshold: AlertThresholdLevel;
  permissionState: NotificationPermission | 'unsupported';
  recentAlerts: TriggeredAirAlert[];
  onToggleAlerts: () => void;
  onThresholdChange: (next: AlertThresholdLevel) => void;
  onSendTestAlert: () => void;
}

export function AirQualityAlertPanel({
  snapshot,
  alertsEnabled,
  alertThreshold,
  permissionState,
  recentAlerts,
  onToggleAlerts,
  onThresholdChange,
  onSendTestAlert,
}: AirQualityAlertPanelProps) {
  const evaluation = snapshot ? evaluateThresholdBreach(snapshot, alertThreshold) : null;
  const breached = Boolean(evaluation?.breached);

  const permissionLabel =
    permissionState === 'granted'
      ? 'Notifications permitted'
      : permissionState === 'denied'
      ? 'Blocked in browser settings'
      : permissionState === 'unsupported'
      ? 'Browser notifications unsupported'
      : 'Permission prompt on enable';

  return (
    <section
      aria-label="Air quality threshold alert controls"
      className="aura-card divide-y divide-slate-200/75 dark:divide-white/[0.08]"
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                alertsEnabled && breached
                  ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white'
                  : alertsEnabled
                  ? 'bg-gradient-to-br from-sky-500 to-cyan-500 text-white'
                  : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
              }`}
            >
              {alertsEnabled ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <BellOff className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Threshold Browser Alerts
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {permissionLabel}
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>Auto-checks every 5 min</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSendTestAlert}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Test Alert
            </button>
            <button
              type="button"
              onClick={onToggleAlerts}
              aria-pressed={alertsEnabled}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs ${
                alertsEnabled && breached
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white'
                  : alertsEnabled
                  ? 'bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 dark:from-sky-400 dark:to-cyan-400 dark:text-slate-950 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-white'
              }`}
            >
              {alertsEnabled ? (
                <>
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Alerts Active</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5" />
                  <span>Enable Alerts</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Threshold Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Trigger Notification When Air Quality Drops
            </span>
            {evaluation && (
              <span
                className={`font-mono tabular-nums font-semibold ${
                  evaluation.breached
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {evaluation.breached ? 'Threshold Exceeded' : 'Within Threshold'}
              </span>
            )}
          </div>

          <div
            role="group"
            aria-label="Alert threshold level"
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
          >
            <button
              type="button"
              aria-pressed={alertThreshold === 'below-good'}
              onClick={() => onThresholdChange('below-good')}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-all text-left cursor-pointer border ${
                alertThreshold === 'below-good'
                  ? 'bg-white dark:bg-slate-800 border-emerald-300/70 dark:border-emerald-500/40 text-slate-900 dark:text-white shadow-xs'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <span className="w-2 h-2 rounded-full bg-gradient-to-r from-emerald-400 to-amber-400 shrink-0" aria-hidden="true" />
                Below Good
              </span>
              <span className="block font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-3.5">
                US AQI &gt; 50 (Moderate+)
              </span>
            </button>

            <button
              type="button"
              aria-pressed={alertThreshold === 'below-moderate'}
              onClick={() => onThresholdChange('below-moderate')}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-all text-left cursor-pointer border ${
                alertThreshold === 'below-moderate'
                  ? 'bg-white dark:bg-slate-800 border-amber-300/70 dark:border-amber-500/40 text-slate-900 dark:text-white shadow-xs'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <span className="w-2 h-2 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 shrink-0" aria-hidden="true" />
                Below Moderate
              </span>
              <span className="block font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-3.5">
                US AQI &gt; 100 (Sensitive+)
              </span>
            </button>
          </div>
        </div>

        {alertsEnabled && permissionState === 'denied' && (
          <p
            role="status"
            aria-live="polite"
            className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-2"
          >
            Browser notifications are blocked in site settings. Allow notifications for this site to receive desktop popups; in-app alert banners remain active.
          </p>
        )}
      </div>

      {/* Recent Triggered Alerts Log */}
      {recentAlerts.length > 0 && (
        <div className="px-5 py-3.5 sm:px-6 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
              <Bell className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              Recent Threshold Alerts
            </span>
            <span className="font-mono tabular-nums">{recentAlerts.length} logged</span>
          </div>
          <ul aria-live="polite" className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {recentAlerts.slice(0, 4).map((item) => {
              const timeStr = formatClockTime(item.triggeredAt);
              return (
                <li key={item.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.isTest ? `[Test] ${item.locationName}` : item.locationName}
                      <span aria-hidden="true" className="mx-1.5 text-slate-400">·</span>
                      <span className="font-mono tabular-nums">
                        {item.usAqi !== null ? `AQI ${Math.round(item.usAqi)}` : item.category}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.category} · Dominant {item.dominantSymbol}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="block">{timeStr}</span>
                    <span className="block">
                      {item.deliveredNativeNotification ? 'Desktop sent' : 'In-app only'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
