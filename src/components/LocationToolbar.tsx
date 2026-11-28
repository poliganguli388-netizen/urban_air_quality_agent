import { useEffect, useRef, useState } from 'react';
import { LocateFixed, Moon, Search, Sun, X } from 'lucide-react';
import { QUICK_CITIES, STRESS_SCENARIOS } from '../constants/auraDefaults';
import type { GeocodeResult } from '../types/airQuality';

interface LocationToolbarProps {
  mode: 'live' | 'simulator';
  onModeChange: (mode: 'live' | 'simulator') => void;
  selectedCityName: string;
  onSelectLocation: (loc: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }) => void;
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onLocateMe: () => void;
  isLocating: boolean;
}

export function LocationToolbar({
  mode,
  onModeChange,
  selectedCityName,
  onSelectLocation,
  selectedScenarioId,
  onSelectScenario,
  isDark,
  onToggleTheme,
  onLocateMe,
  isLocating,
}: LocationToolbarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
        setHighlightedIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setHighlightedIdx(-1);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { results?: GeocodeResult[] };
          setResults(data.results ?? []);
          setHighlightedIdx(-1);
          setShowDropdown(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setResults([]);
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handlePickResult = (item: GeocodeResult) => {
    onModeChange('live');
    onSelectLocation({
      name: item.name,
      region: item.admin1,
      country: item.country,
      latitude: item.latitude,
      longitude: item.longitude,
    });
    setQuery('');
    setShowDropdown(false);
    setHighlightedIdx(-1);
  };

  const isListOpen = showDropdown && query.trim().length >= 2;
  const activeOptionId =
    isListOpen && highlightedIdx >= 0 && results[highlightedIdx]
      ? `city-option-${results[highlightedIdx].id}`
      : undefined;

  return (
    <section
      aria-label="Location and telemetry mode controls"
      className="aura-card p-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Search + Quick Cities OR Scenario Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          {/* City Search Box */}
          <div ref={containerRef} className="relative w-full sm:w-72 shrink-0">
            <label htmlFor="city-search" className="sr-only">
              Search city for live air quality
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="city-search"
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isListOpen}
              aria-controls="city-search-listbox"
              aria-activedescendant={activeOptionId}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => {
                if (results.length > 0) setShowDropdown(true);
              }}
              onKeyDown={(e) => {
                if (!isListOpen || results.length === 0) {
                  if (e.key === 'Escape') {
                    setShowDropdown(false);
                    setHighlightedIdx(-1);
                  }
                  return;
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightedIdx((prev) => (prev + 1) % results.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightedIdx((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
                } else if (e.key === 'Enter' && highlightedIdx >= 0 && results[highlightedIdx]) {
                  e.preventDefault();
                  handlePickResult(results[highlightedIdx]);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setShowDropdown(false);
                  setHighlightedIdx(-1);
                }
              }}
              placeholder="Search any city worldwide..."
              className="w-full h-10 pl-10 pr-8 text-sm bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setShowDropdown(false);
                  setHighlightedIdx(-1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {isListOpen && (
              <div className="absolute left-0 right-0 top-11 z-40 bg-white dark:bg-[#121723] border border-slate-200/80 dark:border-white/[0.08] rounded-xl shadow-xl overflow-hidden">
                {isSearching ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400"
                  >
                    Searching stations...
                  </div>
                ) : results.length === 0 ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400"
                  >
                    No matching cities found.
                  </div>
                ) : (
                  <ul
                    id="city-search-listbox"
                    role="listbox"
                    aria-label="Matching cities"
                    className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-64 overflow-y-auto"
                  >
                    {results.map((item, idx) => {
                      const isOptionActive = idx === highlightedIdx;
                      return (
                        <li
                          key={item.id}
                          id={`city-option-${item.id}`}
                          role="option"
                          aria-selected={isOptionActive}
                        >
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => handlePickResult(item)}
                            onMouseEnter={() => setHighlightedIdx(idx)}
                            className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              isOptionActive
                                ? 'bg-sky-50 dark:bg-sky-500/15'
                                : 'hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {item.name}
                              {item.admin1 ? `, ${item.admin1}` : ''}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                              {item.country}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLocateMe}
            disabled={isLocating}
            className="lg:hidden h-10 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Locating...' : 'Use My Location'}</span>
          </button>

          {/* Quick City Presets */}
          {mode === 'live' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {QUICK_CITIES.map((city) => {
                const isSelected = selectedCityName.toLowerCase() === city.name.toLowerCase();
                return (
                  <button
                    key={city.name}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectLocation(city)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white shadow-xs'
                        : 'bg-slate-50/90 dark:bg-[#0B0F18] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/[0.08] hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {city.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Mode Switcher + Mobile Theme Toggle */}
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <div
            role="group"
            aria-label="Data source mode"
            className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
          >
            <button
              type="button"
              aria-pressed={mode === 'live'}
              onClick={() => onModeChange('live')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'live'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Live Sensor API
            </button>
            <button
              type="button"
              aria-pressed={mode === 'simulator'}
              onClick={() => onModeChange('simulator')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'simulator'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Scenario Simulator
            </button>
          </div>

          <button
            type="button"
            aria-pressed={isDark}
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F18] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Scenario Simulator Bar */}
      {mode === 'simulator' && (
        <div className="mt-3 pt-3 border-t border-slate-200/75 dark:border-white/[0.08] flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap">
            Stress-Test Scenario:
          </span>
          {STRESS_SCENARIOS.map((sc) => {
            const active = sc.id === selectedScenarioId;
            return (
              <button
                key={sc.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectScenario(sc.id)}
                title={sc.shortDesc}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                    : 'bg-slate-50 dark:bg-[#0B0F18] text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {sc.label}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
