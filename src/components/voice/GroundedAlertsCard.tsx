import { ExternalLink, Globe, Loader2, Search } from 'lucide-react';
import type { AirQualitySnapshot } from '../../types/airQuality';
import { sanitizeExternalUrl } from '../../utils/validation';

export interface GroundedAlertResponse {
  summary: string;
  sources: Array<{ title: string; uri: string }>;
  searchedAt: string;
}

interface GroundedAlertsCardProps {
  snapshot: AirQualitySnapshot | null;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  alertData: GroundedAlertResponse | null;
  isSearching: boolean;
  searchError: string | null;
  onRunSearch: (overrideQuery?: string) => void;
}

const ALERT_PRESETS = [
  'Active air quality alerts',
  'Wildfire smoke plume forecast',
  'Pollen & allergy advisory',
] as const;

export function GroundedAlertsCard({
  snapshot,
  searchQuery,
  onSearchQueryChange,
  alertData,
  isSearching,
  searchError,
  onRunSearch,
}: GroundedAlertsCardProps) {
  return (
    <div className="lg:col-span-6 aura-card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          Live Local Environmental News & Alerts
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Google Search Grounding checks real-time wildfire smoke advisories, public health notices, and pollen alerts for {snapshot?.location.name ?? 'your city'}.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunSearch();
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
          />
          <label htmlFor="grounded-search-input" className="sr-only">
            Search local environmental alerts
          </label>
          <input
            id="grounded-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={`Search alerts for ${snapshot?.location.name ?? 'city'} (e.g., wildfire smoke, pollen)...`}
            className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching || !snapshot}
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl cursor-pointer shrink-0 shadow-xs"
        >
          {isSearching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          Search Web
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {ALERT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              onSearchQueryChange(preset);
              onRunSearch(preset);
            }}
            className="px-2.5 py-1 text-[11px] font-medium bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            {preset}
          </button>
        ))}
      </div>

      {searchError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300"
        >
          {searchError}
        </div>
      )}

      <div aria-live="polite" className="aura-subcard p-4 min-h-[260px] space-y-4">
        {isSearching ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" aria-hidden="true" />
            Querying live public advisories via Google Search Grounding...
          </div>
        ) : alertData ? (
          <>
            <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {alertData.summary}
            </div>

            {alertData.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Grounded Web Sources ({alertData.sources.length})
                </div>
                <ul className="space-y-1.5">
                  {alertData.sources.slice(0, 6).map((src) => {
                    const safeHref = sanitizeExternalUrl(src.uri);
                    if (!safeHref) return null;
                    return (
                      <li key={safeHref}>
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-sky-700 dark:text-sky-400 hover:underline break-all"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{src.title}</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : (
          <div className="py-16 text-center text-xs text-slate-500">
            Select a city or click Search Web to retrieve verified local environmental advisories.
          </div>
        )}
      </div>
    </div>
  );
}
