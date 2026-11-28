import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateThresholdBreach, getThresholdLabel } from '../src/utils/airQualityAlerts.ts';
import type { AirQualitySnapshot } from '../src/types/airQuality.ts';

function makeSnapshot(overrides: Partial<AirQualitySnapshot> = {}): AirQualitySnapshot {
  return {
    source: 'open-meteo-live',
    location: {
      name: 'Los Angeles',
      country: 'United States',
      latitude: 34.0522,
      longitude: -118.2437,
      timezone: 'America/Los_Angeles',
    },
    observedAt: '2026-05-01T12:00',
    usAqi: 42,
    europeanAqi: 30,
    category: 'Good',
    dominantPollutant: {
      key: 'pm2_5',
      label: 'Fine Particulate Matter',
      symbol: 'PM2.5',
      value: 10.2,
      unit: 'µg/m³',
    },
    pollutants: {
      pm2_5: 10.2,
      pm10: 18,
      ozone: 65,
      nitrogen_dioxide: 22,
      carbon_monoxide: 210,
      sulphur_dioxide: 4,
      dust: 2,
      uv_index: 5,
    },
    weather: {
      temperature: 22,
      humidity: 48,
      windSpeed: 12,
      windDirection: 240,
    },
    hourly: [],
    ...overrides,
  };
}

test('getThresholdLabel returns readable EPA labels', () => {
  assert.equal(getThresholdLabel('below-good'), 'Below Good (AQI > 50)');
  assert.equal(getThresholdLabel('below-moderate'), 'Below Moderate (AQI > 100)');
});

test('evaluateThresholdBreach evaluates numeric AQI boundaries accurately', () => {
  const goodSnap = makeSnapshot({ usAqi: 50, category: 'Good' });
  assert.equal(evaluateThresholdBreach(goodSnap, 'below-good').breached, false);
  assert.equal(evaluateThresholdBreach(goodSnap, 'below-moderate').breached, false);

  const modSnap = makeSnapshot({ usAqi: 55, category: 'Moderate' });
  assert.equal(evaluateThresholdBreach(modSnap, 'below-good').breached, true);
  assert.equal(evaluateThresholdBreach(modSnap, 'below-moderate').breached, false);

  const usgSnap = makeSnapshot({ usAqi: 128, category: 'Unhealthy for Sensitive Groups' });
  assert.equal(evaluateThresholdBreach(usgSnap, 'below-moderate').breached, true);
});

test('evaluateThresholdBreach tailors advice by dominant pollutant and handles null AQI', () => {
  const ozoneSnap = makeSnapshot({
    usAqi: 135,
    category: 'Unhealthy for Sensitive Groups',
    dominantPollutant: {
      key: 'ozone',
      label: 'Ground-Level Ozone',
      symbol: 'O₃',
      value: 158,
      unit: 'µg/m³',
    },
  });
  const ozoneEval = evaluateThresholdBreach(ozoneSnap, 'below-moderate');
  assert.match(ozoneEval.advice, /ozone/i);

  const nullUnavailable = makeSnapshot({ usAqi: null, category: 'Unavailable' });
  assert.equal(evaluateThresholdBreach(nullUnavailable, 'below-good').breached, false);
});
