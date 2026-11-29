import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ActiveTab } from '../components/TopBar';
import type { SavedProfilePrefs } from '../contexts/AuthContext';
import {
  DEFAULT_AURA_SYSTEM_PROMPT,
  QUICK_CITIES,
  STRESS_SCENARIOS,
} from '../constants/auraDefaults';
import type {
  AirQualitySnapshot,
  AuraAdvisoryResponse,
  ChatMessage,
  DemographicProfile,
} from '../types/airQuality';
import { fetchJson } from '../utils/apiClient';

export interface SelectedLocation {
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

interface UseAirQualityTelemetryOptions {
  user: User | null;
  savedProfilePrefs: SavedProfilePrefs | null;
  syncProfilePreferences: (demographic: DemographicProfile, customPrompt?: string) => Promise<void>;
  setActiveTab: (tab: ActiveTab) => void;
}

export function useAirQualityTelemetry({
  user,
  savedProfilePrefs,
  syncProfilePreferences,
  setActiveTab,
}: UseAirQualityTelemetryOptions) {
  const [mode, setMode] = useState<'live' | 'simulator'>('live');
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation>(QUICK_CITIES[0]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(STRESS_SCENARIOS[0].id);

  const [snapshot, setSnapshot] = useState<AirQualitySnapshot | null>(null);
  const [isTelemetryLoading, setIsTelemetryLoading] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  const [demographic, setDemographic] = useState<DemographicProfile>('general');
  const [activity, setActivity] = useState<string>('Morning 5km outdoor run');
  const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_AURA_SYSTEM_PROMPT);

  const demographicRef = useRef(demographic);
  demographicRef.current = demographic;
  const activityRef = useRef(activity);
  activityRef.current = activity;
  const systemPromptRef = useRef(systemPrompt);
  systemPromptRef.current = systemPrompt;

  const [advisory, setAdvisory] = useState<AuraAdvisoryResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [advisoryError, setAdvisoryError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatting, setIsChatting] = useState(false);

  const advisoryRequestIdRef = useRef(0);
  const telemetryRequestIdRef = useRef(0);
  const advisoryAbortRef = useRef<AbortController | null>(null);
  const telemetryAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!savedProfilePrefs) return;
    setDemographic(savedProfilePrefs.preferredDemographic);
    if (savedProfilePrefs.customPrompt) {
      setSystemPrompt(savedProfilePrefs.customPrompt);
    }
  }, [savedProfilePrefs]);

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
        const data = await fetchJson<AuraAdvisoryResponse>('/api/advisory', {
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
        if (reqId !== advisoryRequestIdRef.current) return;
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

  const loadLiveTelemetry = useCallback(
    async (loc: SelectedLocation) => {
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

        const data = await fetchJson<AirQualitySnapshot>(`/api/air-quality?${params.toString()}`, {
          signal: controller.signal,
        });
        if (reqId !== telemetryRequestIdRef.current) return;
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

  useEffect(() => {
    void loadLiveTelemetry(QUICK_CITIES[0]);
    return () => {
      telemetryAbortRef.current?.abort();
      advisoryAbortRef.current?.abort();
    };
  }, [loadLiveTelemetry]);

  const handleSelectLocation = useCallback(
    (loc: SelectedLocation) => {
      setGeoNotice(null);
      setSelectedLocation(loc);
      setMode('live');
      void loadLiveTelemetry(loc);
    },
    [loadLiveTelemetry]
  );

  const handleModeChange = useCallback(
    (nextMode: 'live' | 'simulator') => {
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
    },
    [activity, demographic, generateAdvisory, loadLiveTelemetry, selectedLocation, selectedScenarioId, systemPrompt]
  );

  const handleSelectScenario = useCallback(
    (id: string) => {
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
    },
    [activity, demographic, generateAdvisory, systemPrompt]
  );

  const handleDemographicChange = useCallback(
    (nextDemo: DemographicProfile) => {
      setDemographic(nextDemo);
      if (user) {
        void syncProfilePreferences(nextDemo).catch((err) =>
          console.error('Failed to sync demographic preference:', err)
        );
      }
      if (snapshot) {
        void generateAdvisory(snapshot, nextDemo, activity, systemPrompt);
      }
    },
    [activity, generateAdvisory, snapshot, syncProfilePreferences, systemPrompt, user]
  );

  const handleLocateMe = useCallback(() => {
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
          const revData = await fetchJson<{
            name: string;
            region?: string;
            country?: string;
          }>(`/api/reverse-geocode?lat=${lat}&lon=${lon}`);
          const loc: SelectedLocation = {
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
  }, [loadLiveTelemetry, setActiveTab]);

  const handleSendChat = useCallback(
    async (question: string) => {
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
        const data = await fetchJson<{ reply?: string; timestamp?: string }>('/api/chat', {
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
    },
    [chatMessages, demographic, snapshot, systemPrompt]
  );

  const handleSavePrompt = useCallback(
    (nextPrompt: string) => {
      setSystemPrompt(nextPrompt);
      if (user) {
        void syncProfilePreferences(demographic, nextPrompt).catch((err) =>
          console.error('Failed to sync custom prompt:', err)
        );
      }
      if (snapshot) {
        void generateAdvisory(snapshot, demographic, activity, nextPrompt);
      }
    },
    [activity, demographic, generateAdvisory, snapshot, syncProfilePreferences, user]
  );

  return {
    mode,
    selectedLocation,
    selectedScenarioId,
    snapshot,
    isTelemetryLoading,
    telemetryError,
    isLocating,
    geoNotice,
    dismissGeoNotice: () => setGeoNotice(null),
    demographic,
    activity,
    setActivity,
    systemPrompt,
    advisory,
    isGenerating,
    advisoryError,
    chatMessages,
    isChatting,
    generateAdvisory,
    loadLiveTelemetry,
    handleSelectLocation,
    handleModeChange,
    handleSelectScenario,
    handleDemographicChange,
    handleLocateMe,
    handleSendChat,
    handleSavePrompt,
  };
}
