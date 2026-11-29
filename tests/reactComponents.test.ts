import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdvisoryPanel } from '../src/components/AdvisoryPanel.tsx';
import { AirQualityAlertPanel } from '../src/components/AirQualityAlertPanel.tsx';
import { ActiveAlertBanner, GeoNoticeBanner, QuotaExceededBanner } from '../src/components/AppAlertBanners.tsx';
import { EpaReferenceView } from '../src/components/EpaReferenceView.tsx';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { TelemetryPanel } from '../src/components/TelemetryPanel.tsx';
import { VitalKpiStrip } from '../src/components/VitalKpiStrip.tsx';
import type { AirQualitySnapshot, AuraAdvisoryResponse } from '../src/types/airQuality.ts';

const MOCK_SNAPSHOT: AirQualitySnapshot = {
  location: {
    name: 'Tokyo',
    country: 'Japan',
    latitude: 35.68,
    longitude: 139.69,
    timezone: 'Asia/Tokyo',
  },
  observedAt: '2026-11-29T12:00:00Z',
  source: 'open-meteo-live',
  usAqi: 124,
  europeanAqi: 56,
  category: 'Unhealthy for Sensitive Groups',
  dominantPollutant: {
    key: 'pm2_5',
    label: 'Fine Particulate Matter',
    symbol: 'PM2.5',
    value: 44.8,
    unit: 'µg/m³',
  },
  pollutants: {
    pm2_5: 44.8,
    pm10: 58.2,
    ozone: 62.0,
    nitrogen_dioxide: null,
    carbon_monoxide: 310,
    sulphur_dioxide: 6.4,
    dust: 9.0,
    uv_index: 4.5,
  },
  weather: {
    temperature: 14.3,
    humidity: 55,
    windSpeed: 8.2,
    windDirection: 135,
  },
  previousHourly: [
    { time: '2026-11-29T11:00:00Z', usAqi: 112, pm2_5: 39.5, ozone: 58.0, nitrogen_dioxide: null },
  ],
  hourly: [
    { time: '2026-11-29T12:00:00Z', usAqi: 124, pm2_5: 44.8, ozone: 62.0, nitrogen_dioxide: null },
    { time: '2026-11-29T13:00:00Z', usAqi: 118, pm2_5: 40.0, ozone: 65.0, nitrogen_dioxide: null },
  ],
};

const MOCK_ADVISORY: AuraAdvisoryResponse = {
  summary: {
    locationAndScore: 'Tokyo — US AQI 124',
    categoryName: 'Unhealthy for Sensitive Groups',
    dominantPollutant: 'PM2.5 (44.8 µg/m³)',
    primaryRisk: 'Elevated fine particulate accumulation',
  },
  outdoorAdvisory: {
    exerciseGuidance: 'Shift vigorous outdoor runs indoors.',
    bestTimeWindow: '13:00–15:00 local',
    commutingTip: 'Avoid arterial avenues.',
    maskRequirement: 'Wear a well-fitted N95/FFP2 respirator.',
  },
  indoorHacks: {
    ventilationAdvice: 'Keep windows sealed during traffic peaks.',
    ventilationWindow: '14:00–15:00',
    purificationAdvice: 'Run HEPA purifier on medium-high.',
  },
  sensitiveGroupAlerts: ['Asthmatic residents should limit prolonged exertion.'],
  missingDataNotes: ['NO₂ sensor reading is unavailable for this station.'],
  disclaimer: 'Environmental guidance only — not medical advice.',
  markdown: '# Tokyo Air Advisory',
  generatedAt: '2026-11-29T12:05:00Z',
  model: 'gemini-3-flash-preview',
};

describe('React component rendering & accessibility invariants', () => {
  it('renders VitalKpiStrip loading skeleton and populated threshold-breached KPI cards', () => {
    const skeletonHtml = renderToStaticMarkup(
      React.createElement(VitalKpiStrip, {
        snapshot: null,
        alertsEnabled: false,
        alertThreshold: 'below-good',
        onToggleAlerts: () => {},
      })
    );
    assert.match(skeletonHtml, /aria-busy="true"/);

    const kpiHtml = renderToStaticMarkup(
      React.createElement(VitalKpiStrip, {
        snapshot: MOCK_SNAPSHOT,
        alertsEnabled: true,
        alertThreshold: 'below-moderate',
        onToggleAlerts: () => {},
      })
    );
    assert.match(kpiHtml, /aria-label="Environmental vital summary"/);
    assert.match(kpiHtml, /124/);
    assert.match(kpiHtml, /Threshold Exceeded/);
    assert.match(kpiHtml, /aria-pressed="true"/);
  });

  it('renders TelemetryPanel error state, unavailable pollutant fallback, and D3 chart', () => {
    const errHtml = renderToStaticMarkup(
      React.createElement(TelemetryPanel, {
        snapshot: null,
        isLoading: false,
        error: 'Upstream station offline',
        onRefresh: () => {},
      })
    );
    assert.match(errHtml, /role="alert"/);
    assert.match(errHtml, /Retry Sensor Fetch/);

    const panelHtml = renderToStaticMarkup(
      React.createElement(TelemetryPanel, {
        snapshot: MOCK_SNAPSHOT,
        isLoading: false,
        error: null,
        onRefresh: () => {},
      })
    );
    assert.match(panelHtml, /Tokyo, Japan/);
    assert.match(panelHtml, /Unavailable/);
    assert.match(panelHtml, /24-Hour AQI Trend/);
  });

  it('renders AdvisoryPanel with demographic group roles, missing sensor notice, and disclaimer', () => {
    const html = renderToStaticMarkup(
      React.createElement(AdvisoryPanel, {
        snapshot: MOCK_SNAPSHOT,
        demographic: 'asthma',
        onDemographicChange: () => {},
        activity: 'Morning run',
        onActivityChange: () => {},
        onGenerateAdvisory: () => {},
        advisory: MOCK_ADVISORY,
        isGenerating: false,
        advisoryError: null,
        chatMessages: [
          { id: '1', role: 'user', content: 'Is N95 needed?', timestamp: '2026-11-29T12:06:00Z' },
        ],
        onSendChat: () => {},
        isChatting: false,
        systemPrompt: 'Default prompt',
      })
    );
    assert.match(html, /role="group" aria-label="Resident demographic profile"/);
    assert.match(html, /Sensor Telemetry Notice:/);
    assert.match(html, /Environmental guidance only/);
    assert.match(html, /Is N95 needed\?/);
  });

  it('renders AirQualityAlertPanel, EpaReferenceView accessible table, AppAlertBanners, and ErrorBoundary', () => {
    const alertPanelHtml = renderToStaticMarkup(
      React.createElement(AirQualityAlertPanel, {
        snapshot: MOCK_SNAPSHOT,
        alertsEnabled: true,
        alertThreshold: 'below-good',
        permissionState: 'denied',
        recentAlerts: [
          {
            id: 'a1',
            locationName: 'Tokyo',
            usAqi: 124,
            category: 'Unhealthy for Sensitive Groups',
            threshold: 'below-good',
            dominantSymbol: 'PM2.5',
            message: 'Stay indoors',
            triggeredAt: '2026-11-29T12:00:00Z',
            deliveredNativeNotification: false,
          },
        ],
        onToggleAlerts: () => {},
        onThresholdChange: () => {},
        onSendTestAlert: () => {},
      })
    );
    assert.match(alertPanelHtml, /Threshold Browser Alerts/);
    assert.match(alertPanelHtml, /Browser notifications are blocked/);

    const epaHtml = renderToStaticMarkup(React.createElement(EpaReferenceView));
    assert.match(epaHtml, /<caption class="sr-only">/);
    assert.match(epaHtml, /<th scope="col"/);
    assert.match(epaHtml, /Hazardous/);

    const bannersHtml = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        React.createElement(QuotaExceededBanner),
        React.createElement(GeoNoticeBanner, { message: 'GPS timeout', onDismiss: () => {} }),
        React.createElement(ActiveAlertBanner, {
          alert: {
            id: 'a2',
            locationName: 'Tokyo',
            usAqi: 124,
            category: 'Unhealthy for Sensitive Groups',
            threshold: 'below-good',
            dominantSymbol: 'PM2.5',
            message: 'Alert body',
            triggeredAt: '2026-11-29T12:00:00Z',
            deliveredNativeNotification: true,
          },
          onDismiss: () => {},
        })
      )
    );
    assert.match(bannersHtml, /role="alert"/);
    assert.match(bannersHtml, /GPS timeout/);

    const derived = ErrorBoundary.getDerivedStateFromError(
      new Error(JSON.stringify({ error: 'Missing permission', operationType: 'write' }))
    );
    assert.equal(derived.hasError, true);
    assert.equal(derived.errorMessage, 'Data sync error (write): Missing permission');
  });
});
