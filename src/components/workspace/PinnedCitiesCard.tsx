import { Trash2 } from 'lucide-react';
import type { SavedCityDoc } from '../../contexts/AuthContext';

interface PinnedCitiesCardProps {
  savedCities: SavedCityDoc[];
  onSelectCity: (loc: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }) => void;
  onRemoveCity: (id: string) => void;
}

export function PinnedCitiesCard({
  savedCities,
  onSelectCity,
  onRemoveCity,
}: PinnedCitiesCardProps) {
  return (
    <div className="aura-card p-5 space-y-3">
      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
        Pinned Monitoring Cities ({savedCities.length})
      </h3>
      {savedCities.length === 0 ? (
        <p className="text-xs text-slate-500 py-3">
          No cities pinned yet. Use &ldquo;Pin City&rdquo; above to save any station worldwide.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {savedCities.map((city) => (
            <li key={city.id} className="py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  onSelectCity({
                    name: city.name,
                    region: city.region,
                    country: city.country,
                    latitude: city.latitude,
                    longitude: city.longitude,
                  })
                }
                className="text-left flex-1 min-w-0 cursor-pointer group"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 truncate">
                  {city.name}
                  {city.country ? `, ${city.country}` : ''}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Last AQI: {city.lastAqi ?? '—'} · {city.lastCategory ?? 'Station'}
                </div>
              </button>
              <button
                type="button"
                aria-label={`Remove ${city.name}`}
                onClick={() => onRemoveCity(city.id)}
                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
