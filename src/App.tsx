import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AdvisoryPanel } from './components/AdvisoryPanel';
import { AirQualityAlertPanel } from './components/AirQualityAlertPanel';
import { AirQualityMapView } from './components/AirQualityMapView';
import { Atmosphere3DView } from './components/Atmosphere3DView';
import { EpaReferenceView } from './components/EpaReferenceView';
import { HourlyForecastChart } from './components/HourlyForecastChart';
import { LocationToolbar } from './components/LocationToolbar';
import { PromptLabView } from './components/PromptLabView';
import { TelemetryPanel } from './components/TelemetryPanel';
import { TopBar, type ActiveTab } from './components/TopBar';
import { VitalKpiStrip } from './components/VitalKpiStrip';
import { VoiceAndSearchPanel } from './components/VoiceAndSearchPanel';
import { WorkspaceHistoryView } from './components/WorkspaceHistoryView';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { useAuth } from './contexts/AuthContext';
import {
  DEFAULT_AURA_SYSTEM_PROMPT,
  QUICK_CITIES,
  STRESS_SCENARIOS,
} from './constants/auraDefaults';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  AuraAdvisoryResponse,
  ChatMessage,
  DemographicProfile,
  TriggeredAirAlert,
} from './types/airQuality';
import {
  evaluateThresholdBreach,
  getNotificationPermissionState,
  getThresholdLabel,
  requestBrowserNotificationPermission,
  sendBrowserAirAlert,
} from './utils/airQualityAlerts';

const ALERT_PREFS_STORAGE_KEY = 'aura_alert_prefs_v1';

function readStoredAlertPrefs(): { enabled: boolean; threshold: AlertThresholdLevel } {
  try {
    const raw = localStorage.getItem(ALERT_PREFS_STORAGE_KEY);
    if (!raw) return { enabled: false, threshold: 'below-moderate' };
    const parsed = JSON.parse(raw) as { enabled?: unknown; threshold?: unknown };
    return {
      enabled: Boolean(parsed.enabled),
      threshold:
        parsed.threshold === 'below-good' || parsed.threshold === 'below-moderate'
          ? parsed.threshold
          : 'below-moderate',
    };
  } catch {
    return { enabled: false, threshold: 'below-moderate' };
  }
}

export default function App() {
  const {
    user,
    savedAlertPrefs,
    savedProfilePrefs,
    syncProfilePreferences,
    syncAlertPreferences,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('monitor');
  const [isDark, setIsDark] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Data mode: live Open-Meteo API vs calibrated scenario simulator
  const [mode, setMode] = useState<'live' | 'simulator'>('live');
  const [selectedLocation, setSelectedLocation] = useState<{
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
  }>(QUICK_CITIES[0]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(STRESS_SCENARIOS[0].id);

  // Telemetry state
  const [snapshot, setSnapshot] = useState<AirQualitySnapshot | null>(null);
  const [isTelemetryLoading, setIsTelemetryLoading] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  // Resident context & Prompt state
  const [demographic, setDemographic] = useState<DemographicProfile>('general');
  const [activity, setActivity] = useState<string>('Morning 5km outdoor run');
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_AURA_SYSTEM_PROMPT);

  // Refs to avoid stale closures inside background polling & telemetry reload callbacks
  const demographicRef = useRef(demographic);
  demographicRef.current = demographic;
  const activityRef = useRef(activity);
  activityRef.current = activity;
  const systemPromptRef = useRef(systemPrompt);
  systemPromptRef.current = systemPrompt;

  // Advisory & Chat state
  const [advisory, setAdvisory] = useState<AuraAdvisoryResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatting, setIsChatting] = useState(false);

  const advisoryRequestIdRef = useRef(0);
  const telemetryRequestIdRef = useRef(0);
  const advisoryAbortRef = useRef<AbortController | null>(null);
  const telemetryAbortRef = useRef<AbortController | null>(null);

  // Threshold-based browser notification alert state
  const [initialAlertPrefs] = useState(readStoredAlertPrefs);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(initialAlertPrefs.enabled);
  const [alertThreshold, setAlertThreshold] = useState<AlertThresholdLevel>(
    initialAlertPrefs.threshold
  );
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getNotificationPermissionState);
  const [recentAlerts, setRecentAlerts] = useState<TriggeredAirAlert[]>([]);
  const [activeAlertBanner, setActiveAlertBanner] = useState<TriggeredAirAlert | null>(null);
  const lastAlertKeyRef = useRef<string | null>(null);

  // Sync dark class on documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Listen for Google Maps Platform quota exhaustion (Case A)
  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  // Hydrate alert preferences from Firestore when user signs in
  useEffect(() => {
    if (!savedAlertPrefs) return;
    setAlertsEnabled(savedAlertPrefs.alertsEnabled);
    setAlertThreshold(savedAlertPrefs.alertThreshold);
    try {
      localStorage.setItem(
        ALERT_PREFS_STORAGE_KEY,
        JSON.stringify({
          enabled: savedAlertPrefs.alertsEnabled,
          threshold: savedAlertPrefs.alertThreshold,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [savedAlertPrefs]);

  // Hydrate demographic & custom prompt from Firestore when user signs in
  useEffect(() => {
    if (!savedProfilePrefs) return;
    setDemographic(savedProfilePrefs.preferredDemographic);
    if (savedProfilePrefs.customPrompt) {
      setSystemPrompt(savedProfilePrefs.customPrompt);
    }
  }, [savedProfilePrefs]);

  // Generate Aura Advisory whenever snapshot / demographic / systemPrompt changes
  const generateAdvisory = useCallback(
    async (
      targetSnapshot: AirQualitySnapshot,
      targetDemographic: DemographicProfile,
      targetActivity: string,
      targetPrompt: string
    ) => {
      advisoryAbortRef.current?.abort();
      const controller = new AbortController();
      advisoryAbortRef.current = controller;

      const reqId = ++advisoryRequestIdRef.current;
      setIsGenerating(true);
      setAdvisoryError(null);

      try {
        const res = await fetch('/api/advisory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            airQuality: targetSnapshot,
            demographic: targetDemographic,
            activity: targetActivity,
            customSystemPrompt: targetPrompt,
          }),
        });
        const data = (await res.json()) as AuraAdvisoryResponse & { error?: string };
        if (reqId !== advisoryRequestIdRef.current) return;
        if (!res.ok) {
          throw new Error(data.error || `Server error (${res.status})`);
        }
        setAdvisory(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (reqId !== advisoryRequestIdRef.current) return;
        setAdvisoryError(err instanceof Error ? err.message : 'Failed to generate advisory.');
      } finally {
        if (reqId === advisoryRequestIdRef.current) {
          setIsGenerating(false);
        }
      }
    },
    []
  );

  // Fetch live air quality from /api/air-quality (with AbortController & race-condition guard)
  const loadLiveTelemetry = useCallback(
    async (loc: typeof selectedLocation) => {
      telemetryAbortRef.current?.abort();
      const controller = new AbortController();
      telemetryAbortRef.current = controller;

      const reqId = ++telemetryRequestIdRef.current;
      setIsTelemetryLoading(true);
      setTelemetryError(null);
      try {
        const params = new URLSearchParams({
          lat: String(loc.latitude),
          lon: String(loc.longitude),
          name: loc.name,
        });
        if (loc.region) params.set('region', loc.region);
        if (loc.country) params.set('country', loc.country);

        const res = await fetch(`/api/air-quality?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as AirQualitySnapshot & { error?: string };
        if (reqId !== telemetryRequestIdRef.current) return;
        if (!res.ok) {
          throw new Error(data.error || `Telemetry error (${res.status})`);
        }
        setSnapshot(data);
        setChatMessages([]);
        void generateAdvisory(
          data,
          demographicRef.current,
          activityRef.current,
          systemPromptRef.current
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (reqId !== telemetryRequestIdRef.current) return;
        setTelemetryError(
          err instanceof Error ? err.message : 'Unable to fetch air quality telemetry.'
        );
      } finally {
        if (reqId === telemetryRequestIdRef.current) {
          setIsTelemetryLoading(false);
        }
      }
    },
    [generateAdvisory]
  );

  // Initial load & unmount abort cleanup
  useEffect(() => {
    void loadLiveTelemetry(QUICK_CITIES[0]);
    return () => {
      telemetryAbortRef.current?.abort();
      advisoryAbortRef.current?.abort();
    };
  }, [loadLiveTelemetry]);

  const handleSelectLocation = (loc: typeof selectedLocation) => {
    setGeoNotice(null);
    setSelectedLocation(loc);
    setMode('live');
    void loadLiveTelemetry(loc);
  };

  const handleModeChange = (nextMode: 'live' | 'simulator') => {
    setMode(nextMode);
    setGeoNotice(null);
    setTelemetryError(null);
    if (nextMode === 'simulator') {
      const scenario =
        STRESS_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? STRESS_SCENARIOS[0];
      const freshSnapshot: AirQualitySnapshot = {
        ...scenario.snapshot,
        observedAt: new Date().toISOString(),
      };
      setSnapshot(freshSnapshot);
      setChatMessages([]);
      void generateAdvisory(freshSnapshot, demographic, activity, systemPrompt);
    } else {
      void loadLiveTelemetry(selectedLocation);
    }
  };

  const handleSelectScenario = (id: string) => {
    setSelectedScenarioId(id);
    setMode('simulator');
    setTelemetryError(null);
    const scenario = STRESS_SCENARIOS.find((s) => s.id === id) ?? STRESS_SCENARIOS[0];
    const freshSnapshot: AirQualitySnapshot = {
      ...scenario.snapshot,
      observedAt: new Date().toISOString(),
    };
    setSnapshot(freshSnapshot);
    setChatMessages([]);
    void generateAdvisory(freshSnapshot, demographic, activity, systemPrompt);
  };

  const handleDemographicChange = (nextDemo: DemographicProfile) => {
    setDemographic(nextDemo);
    if (user) {
      void syncProfilePreferences(nextDemo).catch((err) =>
        console.error('Failed to sync demographic preference:', err)
      );
    }
    if (snapshot) {
      void generateAdvisory(snapshot, nextDemo, activity, systemPrompt);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGeoNotice('Geolocation is not supported by this browser.');
      return;
    }
    setIsLocating(true);
    setGeoNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        try {
          const revRes = await fetch(`/api/reverse-geocode?lat=${lat}&lon=${lon}`);
          const revData = (await revRes.json()) as {
            name: string;
            region?: string;
            country?: string;
          };
          const loc = {
            name: revData.name || 'Current Location',
            region: revData.region,
            country: revData.country,
            latitude: lat,
            longitude: lon,
          };
          setActiveTab('monitor');
          setMode('live');
          setSelectedLocation(loc);
          await loadLiveTelemetry(loc);
        } catch {
          setGeoNotice('Detected coordinates, but reverse lookup failed.');
        } finally {
          setIsLocating(false);
        }
      },
      (err) => {
        setIsLocating(false);
        setGeoNotice(err.message || 'Location permission was declined.');
      },
      { timeout: 10000 }
    );
  };

  const handleSendChat = async (question: string) => {
    if (!snapshot) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setIsChatting(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          airQuality: snapshot,
          demographic,
          messages: chatMessages.map((m) => ({ role: m.role, content: m.content })),
          question,
          customSystemPrompt: systemPrompt,
        }),
      });
      const data = (await res.json()) as { reply?: string; timestamp?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Chat request failed');
      }
      setChatMessages([
        ...nextHistory,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply ?? 'No reply received.',
          timestamp: data.timestamp ?? new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatMessages([
        ...nextHistory,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Unable to reach Aura right now: ${
            err instanceof Error ? err.message : 'Network error'
          }`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsChatting(false);
    }
  };

  const handleSavePrompt = (nextPrompt: string) => {
    setSystemPrompt(nextPrompt);
    if (user) {
      void syncProfilePreferences(demographic, nextPrompt).catch((err) =>
        console.error('Failed to sync custom prompt:', err)
      );
    }
    if (snapshot) {
      void generateAdvisory(snapshot, demographic, activity, nextPrompt);
    }
  };

  const handleRunScenarioTest = (scenarioId: string) => {
    setActiveTab('monitor');
    handleSelectScenario(scenarioId);
  };

  // Persist alert preferences locally and in Firestore when signed in
  const persistAlertPrefs = useCallback(
    (nextEnabled: boolean, nextThreshold: AlertThresholdLevel) => {
      try {
        localStorage.setItem(
          ALERT_PREFS_STORAGE_KEY,
          JSON.stringify({ enabled: nextEnabled, threshold: nextThreshold })
        );
      } catch {
        // Ignore storage errors
      }
      if (user) {
        void syncAlertPreferences(nextEnabled, nextThreshold).catch((err) =>
          console.error('Failed to sync alert preferences:', err)
        );
      }
    },
    [user, syncAlertPreferences]
  );

  const handleToggleAlerts = async () => {
    const nextEnabled = !alertsEnabled;
    if (nextEnabled) {
      const perm = await requestBrowserNotificationPermission();
      setNotificationPermission(perm);
      lastAlertKeyRef.current = null;
    } else {
      setActiveAlertBanner(null);
    }
    setAlertsEnabled(nextEnabled);
    persistAlertPrefs(nextEnabled, alertThreshold);
  };

  const handleAlertThresholdChange = (nextThreshold: AlertThresholdLevel) => {
    lastAlertKeyRef.current = null;
    setAlertThreshold(nextThreshold);
    persistAlertPrefs(alertsEnabled, nextThreshold);
  };

  const handleSendTestAlert = async () => {
    let perm = getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestBrowserNotificationPermission();
    }
    setNotificationPermission(perm);

    const cityLabel = snapshot?.location.name ?? selectedLocation.name;
    const testAqi = snapshot?.usAqi ?? 132;
    const testCategory =
      snapshot && snapshot.category !== 'Good' ? snapshot.category : 'Unhealthy for Sensitive Groups';
    const domSymbol = snapshot?.dominantPollutant.symbol ?? 'PM2.5';
    const thresholdLabel = getThresholdLabel(alertThreshold);

    const title = `Aura Air Alert (Test): ${cityLabel}`;
    const body = `US AQI ${Math.round(testAqi)} (${testCategory}) · Dominant ${domSymbol}. Threshold: ${thresholdLabel}.`;

    const delivered = sendBrowserAirAlert({
      title,
      body,
      tag: `aura-test-alert-${Date.now()}`,
      onClick: () => setActiveTab('monitor'),
    });

    const entry: TriggeredAirAlert = {
      id: `alert-test-${Date.now()}`,
      locationName: cityLabel,
      usAqi: testAqi,
      category: testCategory,
      threshold: alertThreshold,
      dominantSymbol: domSymbol,
      message: body,
      triggeredAt: new Date().toISOString(),
      deliveredNativeNotification: delivered,
      isTest: true,
    };

    setActiveAlertBanner(entry);
    setRecentAlerts((prev) => [entry, ...prev].slice(0, 5));
  };

  // Automatic 5-minute background telemetry polling while alerts are enabled in live mode
  useEffect(() => {
    if (!alertsEnabled || mode !== 'live') return;
    const interval = setInterval(() => {
      void loadLiveTelemetry(selectedLocation);
    }, 300_000);
    return () => clearInterval(interval);
  }, [alertsEnabled, mode, selectedLocation, loadLiveTelemetry]);

  // Evaluate live/simulated air quality against chosen threshold
  useEffect(() => {
    if (!alertsEnabled || !snapshot) return;

    const evalResult = evaluateThresholdBreach(snapshot, alertThreshold);
    if (!evalResult.breached) {
      lastAlertKeyRef.current = null;
      setActiveAlertBanner((prev) => (prev?.isTest ? prev : null));
      return;
    }

    const dedupKey = `${snapshot.location.name}:${snapshot.location.latitude.toFixed(
      2
    )},${snapshot.location.longitude.toFixed(2)}:${alertThreshold}:${snapshot.category}:${
      snapshot.source
    }`;

    if (lastAlertKeyRef.current === dedupKey) {
      return;
    }
    lastAlertKeyRef.current = dedupKey;

    const perm = getNotificationPermissionState();
    setNotificationPermission(perm);

    const title = `Air Quality Alert: ${snapshot.location.name} (${evalResult.aqiText})`;
    const body = `Air quality dropped to ${snapshot.category} (${evalResult.thresholdLabel}). Dominant: ${snapshot.dominantPollutant.symbol}. ${evalResult.advice}`;

    const delivered = sendBrowserAirAlert({
      title,
      body,
      tag: `aura-aqi-${snapshot.location.name}-${alertThreshold}`,
      onClick: () => setActiveTab('monitor'),
    });

    const alertRecord: TriggeredAirAlert = {
      id: `alert-${Date.now()}`,
      locationName: snapshot.location.name,
      usAqi: snapshot.usAqi,
      category: snapshot.category,
      threshold: alertThreshold,
      dominantSymbol: snapshot.dominantPollutant.symbol,
      message: body,
      triggeredAt: new Date().toISOString(),
      deliveredNativeNotification: delivered,
    };

    setActiveAlertBanner(alertRecord);
    setRecentAlerts((prev) => [alertRecord, ...prev].slice(0, 5));
  }, [alertsEnabled, alertThreshold, snapshot]);

  const ambientBackgroundTheme = useMemo(() => {
    const aqi = snapshot?.usAqi;
    if (aqi === null || aqi === undefined) {
      return {
        wash: 'from-sky-400/18 via-cyan-300/8 to-transparent dark:from-sky-500/15 dark:via-indigo-500/8 dark:to-transparent',
        orbTop: 'bg-sky-400/20 dark:bg-sky-500/15',
        orbBottom: 'bg-indigo-400/15 dark:bg-cyan-500/12',
      };
    }
    if (aqi <= 50) {
      return {
        wash: 'from-emerald-400/18 via-teal-300/10 to-transparent dark:from-emerald-500/16 dark:via-teal-500/8 dark:to-transparent',
        orbTop: 'bg-emerald-400/22 dark:bg-emerald-500/16',
        orbBottom: 'bg-sky-400/18 dark:bg-cyan-500/12',
      };
    }
    if (aqi <= 100) {
      return {
        wash: 'from-amber-400/18 via-sky-300/8 to-transparent dark:from-amber-500/15 dark:via-sky-500/7 dark:to-transparent',
        orbTop: 'bg-amber-400/22 dark:bg-amber-500/16',
        orbBottom: 'bg-sky-400/16 dark:bg-indigo-500/12',
      };
    }
    if (aqi <= 150) {
      return {
        wash: 'from-orange-400/20 via-amber-300/10 to-transparent dark:from-orange-500/18 dark:via-amber-500/8 dark:to-transparent',
        orbTop: 'bg-orange-400/22 dark:bg-orange-500/16',
        orbBottom: 'bg-amber-400/18 dark:bg-rose-500/12',
      };
    }
    return {
      wash: 'from-rose-500/20 via-fuchsia-400/10 to-transparent dark:from-rose-500/18 dark:via-fuchsia-500/10 dark:to-transparent',
      orbTop: 'bg-rose-400/22 dark:bg-rose-500/16',
      orbBottom: 'bg-fuchsia-400/18 dark:bg-purple-500/14',
    };
  }, [snapshot?.usAqi]);

  return (
    <div className="min-h-screen aura-canvas-bg text-slate-900 dark:text-slate-100 flex flex-col transition-colors relative overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:bg-slate-900 focus:text-white dark:focus:bg-sky-500 dark:focus:text-slate-950 focus:rounded-xl focus:shadow-lg"
      >
        Skip to main content
      </a>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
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
      )}

      <div className="flex-1 flex min-w-0">
        <WorkspaceSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
        />

        <div className="flex-1 flex flex-col min-w-0 relative">
          {/* Dynamic AQI-reactive atmospheric canvas backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden z-0"
          >
            <div
              className={`absolute inset-x-0 top-16 h-80 bg-gradient-to-b ${ambientBackgroundTheme.wash} transition-colors duration-700`}
            />
            <div
              className={`absolute -top-24 right-[8%] w-[420px] h-[420px] rounded-full blur-3xl animate-aura-float transition-colors duration-700 ${ambientBackgroundTheme.orbTop}`}
            />
            <div
              className={`absolute bottom-12 left-[6%] w-[360px] h-[360px] rounded-full blur-3xl animate-aura-float-alt transition-colors duration-700 ${ambientBackgroundTheme.orbBottom}`}
            />
          </div>

          <TopBar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            stationName={
              snapshot
                ? `${snapshot.location.name}${snapshot.location.country ? `, ${snapshot.location.country}` : ''}`
                : selectedLocation.name
            }
            onLocateMe={handleLocateMe}
            isLocating={isLocating}
          />

          <main
            id="main-content"
            tabIndex={-1}
            className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 focus:outline-none"
          >
            {activeAlertBanner && (
              <div
                role="alert"
                className="px-4 py-3 text-xs bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/50 text-amber-950 dark:text-amber-200 rounded-2xl flex items-start justify-between gap-4 shadow-xs animate-aura-enter"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold">
                      {activeAlertBanner.isTest ? 'Test Alert · ' : 'Air Quality Threshold Alert · '}
                      {activeAlertBanner.locationName} (
                      {activeAlertBanner.usAqi !== null
                        ? `US AQI ${Math.round(activeAlertBanner.usAqi)} — `
                        : ''}
                      {activeAlertBanner.category})
                    </p>
                    <p className="text-amber-900/90 dark:text-amber-200/90">
                      {activeAlertBanner.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAlertBanner(null)}
                  className="font-semibold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {geoNotice && (
              <div
                role="status"
                aria-live="polite"
                className="px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl flex items-center justify-between gap-4"
              >
                <span>{geoNotice}</span>
                <button
                  type="button"
                  onClick={() => setGeoNotice(null)}
                  className="font-semibold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div key={activeTab} className="space-y-5 animate-aura-enter">
              {activeTab === 'monitor' && (
                <>
                  <LocationToolbar
                    mode={mode}
                    onModeChange={handleModeChange}
                    selectedCityName={selectedLocation.name}
                    onSelectLocation={handleSelectLocation}
                    selectedScenarioId={selectedScenarioId}
                    onSelectScenario={handleSelectScenario}
                    isDark={isDark}
                    onToggleTheme={() => setIsDark((prev) => !prev)}
                    onLocateMe={handleLocateMe}
                    isLocating={isLocating}
                  />

                  <VitalKpiStrip
                    snapshot={snapshot}
                    alertsEnabled={alertsEnabled}
                    alertThreshold={alertThreshold}
                    onToggleAlerts={() => void handleToggleAlerts()}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left Column: Real-Time Telemetry, Threshold Alerts & 24h Dispersion */}
                    <div className="lg:col-span-5 space-y-5">
                      <TelemetryPanel
                        snapshot={snapshot}
                        isLoading={isTelemetryLoading}
                        error={telemetryError}
                        onRefresh={() => void loadLiveTelemetry(selectedLocation)}
                      />
                      <AirQualityAlertPanel
                        snapshot={snapshot}
                        alertsEnabled={alertsEnabled}
                        alertThreshold={alertThreshold}
                        permissionState={notificationPermission}
                        recentAlerts={recentAlerts}
                        onToggleAlerts={() => void handleToggleAlerts()}
                        onThresholdChange={handleAlertThresholdChange}
                        onSendTestAlert={() => void handleSendTestAlert()}
                      />
                      <HourlyForecastChart hourly={snapshot?.hourly ?? []} />
                    </div>

                    {/* Right Column: Profile Controls, Aura Advisory & Grounded Chat */}
                    <div className="lg:col-span-7">
                      <AdvisoryPanel
                        snapshot={snapshot}
                        demographic={demographic}
                        onDemographicChange={handleDemographicChange}
                        activity={activity}
                        onActivityChange={setActivity}
                        onGenerateAdvisory={(overrideAct) => {
                          if (snapshot) {
                            void generateAdvisory(
                              snapshot,
                              demographic,
                              overrideAct ?? activity,
                              systemPrompt
                            );
                          }
                        }}
                        advisory={advisory}
                        isGenerating={isGenerating}
                        advisoryError={advisoryError}
                        chatMessages={chatMessages}
                        onSendChat={handleSendChat}
                        isChatting={isChatting}
                        systemPrompt={systemPrompt}
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'map' && (
                <AirQualityMapView snapshot={snapshot} onSelectCity={handleSelectLocation} />
              )}

              {activeTab === '3d' && <Atmosphere3DView snapshot={snapshot} />}

              {activeTab === 'voice' && (
                <VoiceAndSearchPanel snapshot={snapshot} demographic={demographic} />
              )}

              {activeTab === 'prompt-lab' && (
                <PromptLabView
                  systemPrompt={systemPrompt}
                  onSavePrompt={handleSavePrompt}
                  onRunScenarioTest={handleRunScenarioTest}
                />
              )}

              {activeTab === 'workspace' && (
                <WorkspaceHistoryView
                  snapshot={snapshot}
                  advisory={advisory}
                  demographic={demographic}
                  activity={activity}
                  onSelectCity={(loc) => {
                    setActiveTab('monitor');
                    handleSelectLocation(loc);
                  }}
                />
              )}

              {activeTab === 'reference' && <EpaReferenceView />}
            </div>
          </main>

          <footer className="relative z-10 border-t border-slate-200/75 dark:border-white/[0.08] bg-white/75 dark:bg-[#0D121E]/85 backdrop-blur-sm">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Aura Urban Air Quality Assistant · Live atmospheric telemetry via Open-Meteo CAMS
              </span>
              <span>
                Environmental guidance only — not a substitute for clinical medical advice.
              </span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
