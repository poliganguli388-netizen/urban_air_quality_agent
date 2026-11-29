import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AirQualitySnapshot } from '../src/types/airQuality.ts';
import {
  computeDominantPollutantDelta,
  computePollutantTrend,
  getAqiGradientStops,
  getAqiRibbonGradient,
  getHeroDialTheme,
  getPollutantAccent,
  isPrimaryTrendKey,
} from '../src/utils/telemetryHelpers.ts';

function makeSnapshot(overrides: Partial<AirQualitySnapshot> = {}): AirQualitySnapshot {
  return {
    location: {
      name: 'San Francisco',
      country: 'United States',
      latitude: 37.77,
      longitude: -122.42,
      timezone: 'America/Los_Angeles',
    },
    observedAt: '2026-11-29T12:00:00Z',
    source: 'open-meteo-live',
    usAqi: 42,
    europeanAqi: 28,
    category: 'Good',
    dominantPollutant: {
      key: 'pm2_5',
      label: 'Fine Particulate Matter',
      symbol: 'PM2.5',
      value: 14.5,
      unit: 'µg/m³',
    },
    pollutants: {
      pm2_5: 14.5,
      pm10: 21,
      ozone: 48,
      nitrogen_dioxide: 18,
      carbon_monoxide: 230,
      sulphur_dioxide: 4,
      dust: 6,
      uv_index: 3.1,
    },
    weather: {
      temperature: 17.2,
      humidity: 64,
      windSpeed: 14.5,
      windDirection: 270,
    },
    previousHourly: [
      { time: '2026-11-29T11:00:00Z', usAqi: 38, pm2_5: 11.2, ozone: 48.1, nitrogen_dioxide: 21.0 },
    ],
    hourly: [
      { time: '2026-11-29T12:00:00Z', usAqi: 42, pm2_5: 14.5, ozone: 48, nitrogen_dioxide: 18 },
      { time: '2026-11-29T13:00:00Z', usAqi: 46, pm2_5: 16.0, ozone: 52, nitrogen_dioxide: 16 },
    ],
    ...overrides,
  };
}

describe('telemetryHelpers', () => {
  it('computes rising, falling, and steady 1-hour pollutant trends accurately', () => {
    const snap = makeSnapshot();

    const pmTrend = computePollutantTrend(snap, 'pm2_5');
    assert.deepEqual(pmTrend, { direction: 'up', delta: 3.3, baselineLabel: 'prior hr' });

    const o3Trend = computePollutantTrend(snap, 'ozone');
    assert.deepEqual(o3Trend, { direction: 'steady', delta: -0.1, baselineLabel: 'prior hr' });

    const no2Trend = computePollutantTrend(snap, 'nitrogen_dioxide');
    assert.deepEqual(no2Trend, { direction: 'down', delta: -3, baselineLabel: 'prior hr' });
  });

  it('falls back to hourly forecast baseline when previousHourly is absent and handles null values', () => {
    const snap = makeSnapshot({ previousHourly: [] });
    const trend = computePollutantTrend(snap, 'pm2_5');
    assert.deepEqual(trend, { direction: 'down', delta: -1.5, baselineLabel: 'hourly trend' });

    const missingSnap = makeSnapshot({
      pollutants: { ...makeSnapshot().pollutants, pm2_5: null },
    });
    assert.equal(computePollutantTrend(missingSnap, 'pm2_5'), null);
  });

  it('computes dominant pollutant delta only when dominant pollutant has a trend key', () => {
    assert.equal(computeDominantPollutantDelta(makeSnapshot()), 3.3);
    const pm10Dom = makeSnapshot({
      dominantPollutant: {
        key: 'pm10',
        label: 'Coarse Particulate Matter',
        symbol: 'PM10',
        value: 21,
        unit: 'µg/m³',
      },
    });
    assert.equal(computeDominantPollutantDelta(pm10Dom), null);
    assert.equal(isPrimaryTrendKey('ozone'), true);
    assert.equal(isPrimaryTrendKey('carbon_monoxide'), false);
  });

  it('maps AQI bands across hero dial, KPI ring gradients, ribbon gradients, and pollutant accents', () => {
    assert.equal(getHeroDialTheme(null).color, '#38bdf8');
    assert.equal(getHeroDialTheme(25).color, '#34d399');
    assert.equal(getHeroDialTheme(80).color, '#fbbf24');
    assert.equal(getHeroDialTheme(130).color, '#fb923c');
    assert.equal(getHeroDialTheme(175).color, '#fb7185');
    assert.equal(getHeroDialTheme(250).color, '#e879f9');

    assert.equal(getAqiGradientStops(null).start, '#94a3b8');
    assert.equal(getAqiGradientStops(35).start, '#10b981');
    assert.equal(getAqiGradientStops(75).start, '#fbbf24');
    assert.equal(getAqiGradientStops(125).start, '#fb923c');
    assert.equal(getAqiGradientStops(175).start, '#f43f5e');
    assert.equal(getAqiGradientStops(240).start, '#d946ef');

    assert.match(getAqiRibbonGradient(null), /sky-400/);
    assert.match(getAqiRibbonGradient(30), /emerald-400/);
    assert.match(getAqiRibbonGradient(85), /amber-400/);
    assert.match(getAqiRibbonGradient(135), /orange-400/);
    assert.match(getAqiRibbonGradient(210), /rose-500/);

    assert.equal(getPollutantAccent('pm2_5').guide, 15);
    assert.equal(getPollutantAccent('ozone').guide, 100);
    assert.equal(getPollutantAccent('nitrogen_dioxide').guide, 25);
    assert.equal(getPollutantAccent('pm10').guide, 45);
    assert.equal(getPollutantAccent('unknown').guide, 40);
  });
});
