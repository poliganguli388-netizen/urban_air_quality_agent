import { ClipboardList, Loader2, Trash2 } from 'lucide-react';

export interface ExposureLogRow {
  id: number;
  cityName: string;
  country: string | null;
  usAqi: number | null;
  category: string;
  dominantPollutant: string;
  pm25: number | null;
  ozone: number | null;
  no2: number | null;
  demographic: string;
  activity: string;
  advisorySummary: string;
  loggedAt: string;
}

interface ExposureLogTableProps {
  exposureLogs: ExposureLogRow[];
  isLoading: boolean;
  onDeleteLog: (id: number) => void;
}

export function ExposureLogTable({
  exposureLogs,
  isLoading,
  onDeleteLog,
}: ExposureLogTableProps) {
  return (
    <div className="aura-card p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          Personal Exposure Check-In Log ({exposureLogs.length})
        </h3>
        {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" aria-hidden="true" />}
      </div>

      {exposureLogs.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">
          No exposure check-ins recorded yet. Log your current city &amp; planned activity above to track environmental exposure over time.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">
              Personal environmental exposure check-in log
            </caption>
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-white/[0.08] text-[11px] uppercase tracking-wider text-slate-500">
                <th scope="col" className="py-2 pr-3">City</th>
                <th scope="col" className="py-2 pr-3">US AQI</th>
                <th scope="col" className="py-2 pr-3">Pollutant</th>
                <th scope="col" className="py-2 pr-3">Profile &amp; Activity</th>
                <th scope="col" className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {exposureLogs.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                    {row.cityName}
                    <div className="text-[11px] font-normal text-slate-500">
                      {new Date(row.loggedAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
                    {row.usAqi ?? '—'} ({row.category})
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {row.dominantPollutant}
                    {row.pm25 !== null && (
                      <span className="block text-[11px] text-slate-500">
                        PM2.5 {row.pm25.toFixed(1)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                    <span className="font-medium capitalize">{row.demographic}</span> ·{' '}
                    {row.activity}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteLog(row.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Delete exposure row for ${row.cityName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
