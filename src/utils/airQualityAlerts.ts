import type { AirQualitySnapshot, AlertThresholdLevel } from '../types/airQuality';

export interface ThresholdEvaluation {
  breached: boolean;
  thresholdLabel: string;
  aqiText: string;
  advice: string;
}

export function getThresholdLabel(threshold: AlertThresholdLevel): string {
  return threshold === 'below-good'
    ? 'Below Good (AQI > 50)'
    : 'Below Moderate (AQI > 100)';
}

export function evaluateThresholdBreach(
  snapshot: AirQualitySnapshot,
  threshold: AlertThresholdLevel
): ThresholdEvaluation {
  const thresholdLabel = getThresholdLabel(threshold);
  const aqiText = snapshot.usAqi !== null ? `US AQI ${Math.round(snapshot.usAqi)}` : snapshot.category;

  let breached = false;
  if (threshold === 'below-good') {
    breached =
      snapshot.usAqi !== null
        ? snapshot.usAqi > 50
        : snapshot.category !== 'Good' && snapshot.category !== 'Unavailable';
  } else {
    breached =
      snapshot.usAqi !== null
        ? snapshot.usAqi > 100
        : snapshot.category !== 'Good' &&
          snapshot.category !== 'Moderate' &&
          snapshot.category !== 'Unavailable';
  }

  let advice = 'Sensitive groups should limit prolonged outdoor exertion.';
  const domKey = snapshot.dominantPollutant.key;
  if ((snapshot.usAqi ?? 0) > 200) {
    advice = 'Avoid prolonged outdoor exertion, seal indoor air gaps, and use HEPA filtration or an N95/FFP2 mask.';
  } else if (domKey === 'pm2_5' || domKey === 'pm10') {
    advice = 'Wear a fitted N95/FFP2 mask outdoors and run indoor HEPA air purification.';
  } else if (domKey === 'ozone') {
    advice = 'Reschedule vigorous outdoor activities to early morning or after sunset when ozone drops.';
  } else if (domKey === 'nitrogen_dioxide' || domKey === 'carbon_monoxide') {
    advice = 'Avoid high-traffic corridors and idling vehicles; choose side streets or green zones.';
  }

  return {
    breached,
    thresholdLabel,
    aqiText,
    advice,
  };
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserAirAlert(params: {
  title: string;
  body: string;
  tag: string;
  onClick?: () => void;
}): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    const notification = new Notification(params.title, {
      body: params.body,
      tag: params.tag,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore window focus restrictions inside embedded frames
      }
      params.onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
