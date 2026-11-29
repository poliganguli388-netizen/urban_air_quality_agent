import { Trash2 } from 'lucide-react';
import type { SavedAdvisoryDoc } from '../../contexts/AuthContext';

interface SavedAdvisoriesCardProps {
  savedAdvisories: SavedAdvisoryDoc[];
  onRemoveAdvisory: (id: string) => void;
}

export function SavedAdvisoriesCard({
  savedAdvisories,
  onRemoveAdvisory,
}: SavedAdvisoriesCardProps) {
  return (
    <div className="aura-card p-5 space-y-3">
      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
        Archived Advisory Reports ({savedAdvisories.length})
      </h3>
      {savedAdvisories.length === 0 ? (
        <p className="text-xs text-slate-500 py-3">
          No saved advisories yet. Click &ldquo;Save Advisory Report&rdquo; above to archive Aura&apos;s current guidance.
        </p>
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {savedAdvisories.map((item) => (
            <div key={item.id} className="aura-subcard p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {item.locationName} · AQI {item.usAqi ?? '—'} ({item.dominantPollutant})
                </span>
                <button
                  type="button"
                  aria-label={`Delete saved advisory for ${item.locationName}`}
                  onClick={() => onRemoveAdvisory(item.id)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="text-[11px] text-slate-500">
                Profile: {item.demographic} {item.activity ? `· ${item.activity}` : ''}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-4 whitespace-pre-wrap">
                {item.markdown}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
