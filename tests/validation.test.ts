import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build6HourAqiSeries,
  clampString,
  isFiniteInRange,
  isValidDemographicProfile,
  sanitizeExternalUrl,
  validateCoordinates,
} from '../src/utils/validation.ts';

test('isValidDemographicProfile accepts allowed profiles and rejects arbitrary strings', () => {
  for (const valid of ['general', 'children', 'seniors', 'asthma', 'athlete']) {
    assert.equal(isValidDemographicProfile(valid), true);
  }
  for (const invalid of ['', 'admin', 'GENERAL', null, undefined, 42, {}]) {
    assert.equal(isValidDemographicProfile(invalid), false);
  }
});

test('clampString trims whitespace and enforces maximum length', () => {
  assert.equal(clampString('   Los Angeles   ', 20), 'Los Angeles');
  assert.equal(clampString('abcdef', 3), 'abc');
  assert.equal(clampString(12345, 10), '');
  assert.equal(clampString(null, 10), '');
});

test('isFiniteInRange validates numeric bounds and rejects NaN or Infinity', () => {
  assert.equal(isFiniteInRange(50, 0, 100), true);
  assert.equal(isFiniteInRange(0, 0, 100), true);
  assert.equal(isFiniteInRange(100, 0, 100), true);
  assert.equal(isFiniteInRange(-0.1, 0, 100), false);
  assert.equal(isFiniteInRange(101, 0, 100), false);
  assert.equal(isFiniteInRange(Number.NaN, 0, 100), false);
  assert.equal(isFiniteInRange(Number.POSITIVE_INFINITY, 0, 100), false);
  assert.equal(isFiniteInRange('50', 0, 100), false);
});

test('validateCoordinates parses valid lat/lon and rejects out-of-range or NaN coordinates', () => {
  assert.deepEqual(validateCoordinates('34.0522', '-118.2437'), {
    lat: 34.0522,
    lon: -118.2437,
  });
  assert.deepEqual(validateCoordinates(-90, 180), { lat: -90, lon: 180 });
  assert.equal(validateCoordinates(90.1, 0), null);
  assert.equal(validateCoordinates(0, -180.1), null);
  assert.equal(validateCoordinates('not-a-number', 10), null);
  assert.equal(validateCoordinates(undefined, 10), null);
});

test('sanitizeExternalUrl allows only http/https links and blocks unsafe schemes', () => {
  assert.equal(
    sanitizeExternalUrl('https://airnow.gov/aqi?city=la'),
    'https://airnow.gov/aqi?city=la'
  );
  assert.equal(sanitizeExternalUrl('http://example.com/alert'), 'http://example.com/alert');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeExternalUrl('/relative/path'), null);
  assert.equal(sanitizeExternalUrl(`https://example.com/${'a'.repeat(2050)}`), null);
});

test('build6HourAqiSeries returns trailing 6 hours ending with current reading and handles duplicates', () => {
  const previousHourly = [
    { time: '2026-05-01T06:00', usAqi: 42, pm2_5: 10, ozone: 50, nitrogen_dioxide: 12 },
    { time: '2026-05-01T07:00', usAqi: 45, pm2_5: 11, ozone: 52, nitrogen_dioxide: 13 },
    { time: '2026-05-01T08:00', usAqi: 51, pm2_5: 13, ozone: 55, nitrogen_dioxide: 14 },
    { time: '2026-05-01T09:00', usAqi: 58, pm2_5: 15, ozone: 58, nitrogen_dioxide: 16 },
    { time: '2026-05-01T10:00', usAqi: 63, pm2_5: 17, ozone: 62, nitrogen_dioxide: 17 },
    { time: '2026-05-01T11:00', usAqi: 68, pm2_5: 19, ozone: 66, nitrogen_dioxide: 18 },
  ];

  const series = build6HourAqiSeries({
    previousHourly,
    hourly: [],
    currentAqi: 74,
    observedAt: '2026-05-01T12:00',
  });

  assert.equal(series.length, 7);
  assert.equal(series[0].aqi, 42);
  assert.equal(series[series.length - 1].aqi, 74);

  const deduped = build6HourAqiSeries({
    previousHourly,
    hourly: [],
    currentAqi: 71,
    observedAt: '2026-05-01T11:15',
  });
  assert.equal(deduped.length, 6);
  assert.equal(deduped[deduped.length - 1].aqi, 71);
});

test('build6HourAqiSeries falls back to forecast hourly points when lookback history is absent', () => {
  const series = build6HourAqiSeries({
    previousHourly: [],
    hourly: [
      { time: '2026-05-01T12:00', usAqi: 81.4, pm2_5: 25, ozone: 70, nitrogen_dioxide: 20 },
      { time: '2026-05-01T13:00', usAqi: null, pm2_5: null, ozone: null, nitrogen_dioxide: null },
      { time: '2026-05-01T14:00', usAqi: 90.6, pm2_5: 29, ozone: 75, nitrogen_dioxide: 22 },
    ],
    currentAqi: 81,
    observedAt: '2026-05-01T12:00',
  });

  assert.deepEqual(series, [
    { time: '2026-05-01T12:00', aqi: 81 },
    { time: '2026-05-01T14:00', aqi: 91 },
  ]);
});
