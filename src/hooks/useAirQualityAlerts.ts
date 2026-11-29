import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ActiveTab } from '../components/TopBar';
import type { SavedAlertPrefs } from '../contexts/AuthContext';
import type {
  AirQualitySnapshot,
  AlertThresholdLevel,
  TriggeredAirAlert,
} from '../types/airQuality';
import {
  evaluateThresholdBreach,
  getNotificationPermissionState,
  getThresholdLabel,
  requestBrowserNotificationPermission,
  sendBrowserAirAlert,
} from '../utils/airQualityAlerts';
import { readStoredAlertPrefs, writeStoredAlertPrefs } from '../utils/ambientTheme';
import type { SelectedLocation } from './useAirQualityTelemetry';

interface UseAirQualityAlertsOptions {
  user: User | null;
  savedAlertPrefs: SavedAlertPrefs | null;
  syncAlertPreferences: (enabled: boolean, threshold: AlertThresholdLevel) => Promise<void>;
  snapshot: AirQualitySnapshot | null;
  mode: 'live' | 'simulator';
  selectedLocation: SelectedLocation;
  loadLiveTelemetry: (loc: SelectedLocation) => Promise<void>;
  setActiveTab: (tab: ActiveTab) => void;
}

export function useAirQualityAlerts({
  user,
  savedAlertPrefs,
  syncAlertPreferences,
  snapshot,
  mode,
  selectedLocation,
  loadLiveTelemetry,
  setActiveTab,
}: UseAirQualityAlertsOptions) {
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

  useEffect(() => {
    if (!savedAlertPrefs) return;
    setAlertsEnabled(savedAlertPrefs.alertsEnabled);
    setAlertThreshold(savedAlertPrefs.alertThreshold);
    writeStoredAlertPrefs(savedAlertPrefs.alertsEnabled, savedAlertPrefs.alertThreshold);
  }, [savedAlertPrefs]);

  const persistAlertPrefs = useCallback(
    (nextEnabled: boolean, nextThreshold: AlertThresholdLevel) => {
      writeStoredAlertPrefs(nextEnabled, nextThreshold);
      if (user) {
        void syncAlertPreferences(nextEnabled, nextThreshold).catch((err) =>
          console.error('Failed to sync alert preferences:', err)
        );
      }
    },
    [user, syncAlertPreferences]
  );

  const handleToggleAlerts = useCallback(async () => {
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
  }, [alertThreshold, alertsEnabled, persistAlertPrefs]);

  const handleAlertThresholdChange = useCallback(
    (nextThreshold: AlertThresholdLevel) => {
      lastAlertKeyRef.current = null;
      setAlertThreshold(nextThreshold);
      persistAlertPrefs(alertsEnabled, nextThreshold);
    },
    [alertsEnabled, persistAlertPrefs]
  );

  const handleSendTestAlert = useCallback(async () => {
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
  }, [alertThreshold, selectedLocation.name, setActiveTab, snapshot]);

  useEffect(() => {
    if (!alertsEnabled || mode !== 'live') return;
    const interval = setInterval(() => {
      void loadLiveTelemetry(selectedLocation);
    }, 300_000);
    return () => clearInterval(interval);
  }, [alertsEnabled, mode, selectedLocation, loadLiveTelemetry]);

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
  }, [alertsEnabled, alertThreshold, setActiveTab, snapshot]);

  return {
    alertsEnabled,
    alertThreshold,
    notificationPermission,
    recentAlerts,
    activeAlertBanner,
    dismissAlertBanner: () => setActiveAlertBanner(null),
    handleToggleAlerts,
    handleAlertThresholdChange,
    handleSendTestAlert,
  };
}
