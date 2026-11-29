import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Plus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AirQualitySnapshot, AuraAdvisoryResponse, DemographicProfile } from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';
import { BenchmarkArchiveCard, type BenchmarkRunRow } from './workspace/BenchmarkArchiveCard';
import { ExposureLogTable, type ExposureLogRow } from './workspace/ExposureLogTable';
import { PinnedCitiesCard } from './workspace/PinnedCitiesCard';
import { SavedAdvisoriesCard } from './workspace/SavedAdvisoriesCard';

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
      const [logsData, benchData] = await Promise.all([
        fetchJson<{ logs?: ExposureLogRow[] }>('/api/history/logs', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchJson<{ runs?: BenchmarkRunRow[] }>('/api/history/benchmarks', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      setExposureLogs(logsData.logs ?? []);
      setBenchmarkRuns(benchData.runs ?? []);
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
      await fetchJson<{ deleted: boolean }>(`/api/history/logs/${logId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setExposureLogs((prev) => prev.filter((item) => item.id !== logId));
    } catch {
      setHistoryError('Unable to delete exposure log entry.');
    }
  };

  if (!user) {
    return (
      <div className="aura-card p-10 text-center max-w-xl mx-auto space-y-4">
        <BookmarkCheck className="w-8 h-8 mx-auto text-sky-600 dark:text-sky-400" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Sign in to Save Stations, Advisories &amp; Exposure History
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
          {isSigningIn ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogIn className="w-4 h-4" aria-hidden="true" />
          )}
          Continue with Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
            <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Pin {snapshot?.location.name ?? 'City'}
          </button>
          <button
            type="button"
            disabled={!snapshot || !advisory || isActionBusy}
            onClick={() => void handleSaveCurrentAdvisory()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100/90 dark:bg-[#0B0F18] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 border border-slate-200/75 dark:border-white/[0.08] rounded-xl disabled:opacity-50 cursor-pointer"
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Save Advisory Report
          </button>
          <button
            type="button"
            disabled={!snapshot || isActionBusy}
            onClick={() => void handleRecordExposureLog()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white rounded-xl disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Log Exposure Check-In
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] rounded-xl cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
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
        <div className="lg:col-span-5 space-y-5">
          <PinnedCitiesCard
            savedCities={savedCities}
            onSelectCity={onSelectCity}
            onRemoveCity={(id) => void removeSavedCity(id)}
          />
          <SavedAdvisoriesCard
            savedAdvisories={savedAdvisories}
            onRemoveAdvisory={(id) => void removeSavedAdvisory(id)}
          />
        </div>

        <div className="lg:col-span-7 space-y-5">
          <ExposureLogTable
            exposureLogs={exposureLogs}
            isLoading={isLoadingHistory}
            onDeleteLog={(id) => void handleDeleteExposureLog(id)}
          />
          <BenchmarkArchiveCard benchmarkRuns={benchmarkRuns} />
        </div>
      </div>
    </div>
  );
}
