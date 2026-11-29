import { RefreshCw } from 'lucide-react';
import type { AirQualitySnapshot } from '../types/airQuality';
import { D3AqiTrendChart } from './D3AqiTrendChart';
import { AqiHeroInstrument } from './telemetry/AqiHeroInstrument';
import { PollutantTelemetryList } from './telemetry/PollutantTelemetryList';

interface TelemetryPanelProps {
  snapshot: AirQualitySnapshot | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function TelemetryPanel({ snapshot, isLoading, error, onRefresh }: TelemetryPanelProps) {
  if (isLoading && !snapshot) {
    return (
      <div aria-busy="true" className="aura-card p-6 space-y-5 animate-pulse">
        <div className="h-40 bg-slate-900/90 dark:bg-white/[0.05] rounded-xl" />
        <div className="h-32 bg-slate-100 dark:bg-white/[0.04] rounded-xl" />
        <div className="space-y-3 pt-4 border-t border-slate-200/80 dark:border-white/[0.08]">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-7 bg-slate-100 dark:bg-white/[0.04] rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div role="alert" className="aura-card border-rose-200 dark:border-rose-900/60 p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Telemetry Unavailable
        </h2>
        <p className="mt-1.5 text-sm text-rose-700 dark:text-rose-400">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 rounded-xl cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Retry Sensor Fetch
        </button>
      </div>
    );
  }

  if (!snapshot) return null;

  return (
    <div className="aura-card overflow-hidden divide-y divide-slate-200/75 dark:divide-white/[0.08]">
      <AqiHeroInstrument snapshot={snapshot} isLoading={isLoading} onRefresh={onRefresh} />
      <D3AqiTrendChart hourly={snapshot.hourly} currentAqi={snapshot.usAqi} />
      <PollutantTelemetryList snapshot={snapshot} />
    </div>
  );
}
