import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  ClipboardList,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AirQualitySnapshot, AuraAdvisoryResponse, DemographicProfile } from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';

interface WorkspaceHistoryViewProps {
  snapshot: AirQualitySnapshot | null;
  advisory: AuraAdvisoryResponse | null;
  demographic: DemographicProfile;
  activity: string;
  onSelectCity: (loc: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }) => void;
}

interface ExposureLogRow {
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

interface BenchmarkRunRow {
  id: number;
  promptTitle: string;
  averageScore: number;
  totalCases: number;
  passedCases: number;
  resultsSummary: string;
  createdAt: string;
}

export function WorkspaceHistoryView({
  snapshot,
  advisory,
  demographic,
  activity,
  onSelectCity,
}: WorkspaceHistoryViewProps) {
  const {
    user,
    isSigningIn,
    authError,
    savedCities,
    savedAdvisories,
    signInWithGoogle,
    signOutUser,
    getIdToken,
    pinCityToFirestore,
    removeSavedCity,
    saveAdvisoryToFirestore,
    removeSavedAdvisory,
  } = useAuth();

  const [exposureLogs, setExposureLogs] = useState<ExposureLogRow[]>([]);
  const [benchmarkRuns, setBenchmarkRuns] = useState<BenchmarkRunRow[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const loadSqlHistory = useCallback(async () => {
    if (!user) return;
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const [logsRes, benchRes] = await Promise.all([
        fetch('/api/history/logs', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/history/benchmarks', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (logsRes.ok) {
        const data = (await logsRes.json()) as { logs?: ExposureLogRow[] };
        setExposureLogs(data.logs ?? []);
      }
      if (benchRes.ok) {
        const data = (await benchRes.json()) as { runs?: BenchmarkRunRow[] };
        setBenchmarkRuns(data.runs ?? []);
      }
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load activity history.');
    } finally {
      setIsLoadingHistory(false);
    }
  }, [user, getIdToken]);

  useEffect(() => {
    if (user) {
      void loadSqlHistory();
    } else {
      setExposureLogs([]);
      setBenchmarkRuns([]);
    }
  }, [user, loadSqlHistory]);

  const handlePinCurrentCity = async () => {
    if (!snapshot) return;
    setIsActionBusy(true);
    setHistoryError(null);
    setStatusNote(null);
    try {
      await pinCityToFirestore(snapshot);
      setStatusNote(`Pinned ${snapshot.location.name} to your saved stations.`);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to pin city right now.');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleSaveCurrentAdvisory = async () => {
    if (!snapshot || !advisory) return;
    setIsActionBusy(true);
    setHistoryError(null);
    setStatusNote(null);
    try {
      await saveAdvisoryToFirestore(snapshot, advisory, demographic, activity);
      setStatusNote(`Saved ${snapshot.location.name} advisory report.`);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to save advisory report.');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleRecordExposureLog = async () => {
    if (!snapshot || !user) return;
    setIsActionBusy(true);
    setHistoryError(null);
    setStatusNote(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await fetchJson<{ log: ExposureLogRow }>('/api/history/logs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          cityName: snapshot.location.name,
          country: snapshot.location.country ?? null,
          latitude: snapshot.location.latitude,
          longitude: snapshot.location.longitude,
          usAqi: snapshot.usAqi !== null ? Math.round(snapshot.usAqi) : null,
          category: snapshot.category,
          dominantPollutant: snapshot.dominantPollutant.symbol,
          pm25: snapshot.pollutants.pm2_5,
          ozone: snapshot.pollutants.ozone,
          no2: snapshot.pollutants.nitrogen_dioxide,
          demographic,
          activity,
          advisorySummary:
            advisory?.summary.primaryRisk ||
            `${snapshot.category} air quality (${snapshot.dominantPollutant.symbol})`,
        }),
      });
      setStatusNote(`Logged ${snapshot.location.name} exposure check-in.`);
      await loadSqlHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to record exposure log.');
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleDeleteExposureLog = async (logId: number) => {
    if (!user) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/history/logs/${logId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setExposureLogs((prev) => prev.filter((item) => item.id !== logId));
      }
    } catch {
      setHistoryError('Unable to delete exposure log entry.');
    }
  };

  if (!user) {
    return (
      <div className="aura-card p-10 text-center max-w-xl mx-auto space-y-4">
        <BookmarkCheck className="w-8 h-8 mx-auto text-sky-600 dark:text-sky-400" />
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Sign in to Save Stations, Advisories & Exposure History
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Connect your Google account to pin monitored cities across devices, archive Aura health advisories, and keep a personal log of AQI exposure and Prompt Lab benchmark runs.
        </p>
        {authError && (
          <div role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {authError}
          </div>
        )}
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          disabled={isSigningIn}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl cursor-pointer shadow-xs"
        >
          {isSigningIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
          Continue with Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Account & Quick Save Bar */}
      <div className="aura-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {user.photoURL && (
            <img
              src={user.photoURL}
              alt={user.displayName ?? 'Resident'}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full border border-slate-200/80 dark:border-white/[0.12]"
            />
          )}
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              {user.displayName || 'Aura Resident'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{user.email}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!snapshot || isActionBusy}
            onClick={() => void handlePinCurrentCity()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100/90 dark:bg-[#0B0F18] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-white/[0.08] rounded-xl disabled:opacity-50 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Pin {snapshot?.location.name ?? 'City'}
          </button>
          <button
            type="button"
            disabled={!snapshot || !advisory || isActionBusy}
            onClick={() => void handleSaveCurrentAdvisory()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100/90 dark:bg-[#0B0F18] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-white/[0.08] rounded-xl disabled:opacity-50 cursor-pointer"
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Save Advisory Report
          </button>
          <button
            type="button"
            disabled={!snapshot || isActionBusy}
            onClick={() => void handleRecordExposureLog()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white rounded-xl disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Exposure Check-In
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] rounded-xl cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {statusNote && (
        <div
          role="status"
          aria-live="polite"
          className="px-4 py-2.5 text-xs bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 rounded-2xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusNote}</span>
        </div>
      )}

      {historyError && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 rounded-lg"
        >
          {historyError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Pinned Stations & Saved Advisories */}
        <div className="lg:col-span-5 space-y-5">
          <div className="aura-card p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Pinned Monitoring Cities ({savedCities.length})
            </h3>
            {savedCities.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No cities pinned yet. Use "Pin City" above to save any station worldwide.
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
                      onClick={() => void removeSavedCity(city.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="aura-card p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Archived Advisory Reports ({savedAdvisories.length})
            </h3>
            {savedAdvisories.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No saved advisories yet. Click "Save Advisory Report" above to archive Aura's current guidance.
              </p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {savedAdvisories.map((item) => (
                  <div
                    key={item.id}
                    className="aura-subcard p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.locationName} · AQI {item.usAqi ?? '—'} ({item.dominantPollutant})
                      </span>
                      <button
                        type="button"
                        aria-label="Delete saved advisory"
                        onClick={() => void removeSavedAdvisory(item.id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
        </div>

        {/* Right: Exposure Check-In Log & Benchmark Run Archive */}
        <div className="lg:col-span-7 space-y-5">
          <div className="aura-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Personal Exposure Check-In Log ({exposureLogs.length})
              </h3>
              {isLoadingHistory && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>

            {exposureLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No exposure check-ins recorded yet. Log your current city & planned activity above to track environmental exposure over time.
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
                      <th scope="col" className="py-2 pr-3">Profile & Activity</th>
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
                            onClick={() => void handleDeleteExposureLog(row.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            aria-label="Delete exposure row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="aura-card p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Challenge 6 Benchmark Run Archive ({benchmarkRuns.length})
            </h3>
            {benchmarkRuns.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Run the 5-case Challenge 6 benchmark suite in Prompt Lab while signed in to persist score history here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {benchmarkRuns.map((run) => (
                  <li key={run.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {run.promptTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {run.passedCases}/{run.totalCases} scenarios passed ·{' '}
                        {new Date(run.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="text-sm font-mono font-bold tabular-nums text-sky-700 dark:text-sky-400">
                      {run.averageScore}/100
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
