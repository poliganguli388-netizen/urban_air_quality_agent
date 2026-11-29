import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyUsAqi,
  determineDominantPollutant,
  getDemographicContext,
  parseJsonSafely,
} from '../src/server/aqiDomain.ts';
import { buildAirQualitySnapshot } from '../src/server/telemetryRoutes.ts';

describe('classifyUsAqi', () => {
  it('maps EPA US AQI numeric bands accurately and handles null/NaN', () => {
    assert.equal(classifyUsAqi(null), 'Unavailable');
    assert.equal(classifyUsAqi(Number.NaN), 'Unavailable');
    assert.equal(classifyUsAqi(0), 'Good');
    assert.equal(classifyUsAqi(50), 'Good');
    assert.equal(classifyUsAqi(51), 'Moderate');
    assert.equal(classifyUsAqi(100), 'Moderate');
    assert.equal(classifyUsAqi(101), 'Unhealthy for Sensitive Groups');
    assert.equal(classifyUsAqi(150), 'Unhealthy for Sensitive Groups');
    assert.equal(classifyUsAqi(151), 'Unhealthy');
    assert.equal(classifyUsAqi(200), 'Unhealthy');
    assert.equal(classifyUsAqi(201), 'Very Unhealthy');
    assert.equal(classifyUsAqi(300), 'Very Unhealthy');
    assert.equal(classifyUsAqi(301), 'Hazardous');
  });
});

describe('determineDominantPollutant', () => {
  it('selects the pollutant with the highest normalized AQI-100 ratio', () => {
    const dom = determineDominantPollutant({
      pm2_5: 12,
      pm10: 25,
      ozone: 210, // 210 / 140 = 1.5 (highest)
      nitrogen_dioxide: 40,
      carbon_monoxide: 500,
      sulphur_dioxide: 5,
    });
    assert.equal(dom.key, 'ozone');
    assert.equal(dom.symbol, 'O₃');
    assert.equal(dom.value, 210);
  });

  it('returns unknown when all pollutant sensors are null or invalid', () => {
    const dom = determineDominantPollutant({
      pm2_5: null,
      pm10: null,
      ozone: Number.NaN,
      nitrogen_dioxide: -5,
      carbon_monoxide: null,
      sulphur_dioxide: null,
    });
    assert.equal(dom.key, 'unknown');
    assert.equal(dom.symbol, 'N/A');
    assert.equal(dom.value, null);
  });
});

describe('getDemographicContext & parseJsonSafely', () => {
  it('returns tailored context descriptions for each demographic profile', () => {
    assert.match(getDemographicContext('children'), /Children/i);
    assert.match(getDemographicContext('seniors'), /Seniors 65\+/i);
    assert.match(getDemographicContext('asthma'), /Asthma/i);
    assert.match(getDemographicContext('athlete'), /Athletes/i);
    assert.match(getDemographicContext('general'), /General Adult/i);
  });

  it('strips markdown JSON fences and falls back safely on invalid payloads', () => {
    assert.deepEqual(parseJsonSafely('```json\n{"score": 98}\n```', { score: 0 }), { score: 98 });
    assert.deepEqual(parseJsonSafely('{"ok":true}', { ok: false }), { ok: true });
    assert.deepEqual(parseJsonSafely('not-json', { fallback: true }), { fallback: true });
    assert.deepEqual(parseJsonSafely(undefined, { empty: 1 }), { empty: 1 });
  });
});

describe('buildAirQualitySnapshot', () => {
  it('constructs live snapshot with 6 prior hours and up to 24 forecast hours', () => {
    const times = Array.from({ length: 12 }, (_, idx) => {
      const hour = String(idx + 6).padStart(2, '0');
      return `2026-11-29T${hour}:00`;
    });

    const snapshot = buildAirQualitySnapshot({
      lat: 37.7749,
      lon: -122.4194,
      cityName: 'San Francisco',
      region: 'California',
      country: 'United States',
      aqData: {
        timezone: 'America/Los_Angeles',
        current: {
          time: '2026-11-29T13:00',
          us_aqi: 64,
          european_aqi: 42,
          pm2_5: 18.2,
          pm10: 24.0,
          ozone: 48.0,
          nitrogen_dioxide: 14.0,
          carbon_monoxide: 220,
          sulphur_dioxide: 2.1,
          dust: 3.0,
          uv_index: 4.5,
        },
        hourly: {
          time: times,
          us_aqi: times.map((_, i) => 40 + i * 3),
          pm2_5: times.map((_, i) => 10 + i),
          ozone: times.map((_, i) => 30 + i * 2),
          nitrogen_dioxide: times.map((_, i) => 12 + i),
        },
      },
      weatherCurrent: {
        temperature_2m: 19.5,
        relative_humidity_2m: 62,
        wind_speed_10m: 15.2,
        wind_direction_10m: 265,
      },
    });

    assert.equal(snapshot.location.name, 'San Francisco');
    assert.equal(snapshot.category, 'Moderate');
    assert.equal(snapshot.dominantPollutant.key, 'pm2_5');
    assert.equal(snapshot.weather.temperature, 19.5);
    assert.equal(snapshot.previousHourly?.length, 6);
    assert.equal(snapshot.previousHourly?.[0].time, '2026-11-29T07:00');
    assert.equal(snapshot.hourly[0].time, '2026-11-29T13:00');
  });
});
