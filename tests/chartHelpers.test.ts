import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getNextScrubIndex, summarizeHourlyWindow } from '../src/utils/chartHelpers.ts';
import { formatClockTime, formatCoordinates, formatShortHour } from '../src/utils/formatting.ts';
import { getAmbientBackgroundTheme, parseStoredAlertPrefs } from '../src/utils/ambientTheme.ts';

describe('chartHelpers', () => {
  it('computes keyboard scrub indices across all navigation keys', () => {
    assert.equal(getNextScrubIndex(null, 10, 'ArrowRight'), 0);
    assert.equal(getNextScrubIndex(0, 10, 'ArrowRight'), 1);
    assert.equal(getNextScrubIndex(9, 10, 'ArrowRight'), 9);
    assert.equal(getNextScrubIndex(null, 10, 'ArrowLeft'), 9);
    assert.equal(getNextScrubIndex(0, 10, 'ArrowLeft'), 0);
    assert.equal(getNextScrubIndex(5, 10, 'Home'), 0);
    assert.equal(getNextScrubIndex(2, 10, 'End'), 9);
    assert.equal(getNextScrubIndex(4, 10, 'Escape'), null);
    assert.equal(getNextScrubIndex(4, 10, 'Tab'), undefined);
    assert.equal(getNextScrubIndex(0, 0, 'ArrowRight'), undefined);
  });

  it('summarizes cleanest and peak hourly AQI points while ignoring nulls', () => {
    const summary = summarizeHourlyWindow([
      { time: '2026-11-29T08:00', usAqi: null, pm2_5: null, ozone: null, nitrogen_dioxide: null },
      { time: '2026-11-29T09:00', usAqi: 42, pm2_5: 10, ozone: 30, nitrogen_dioxide: 12 },
      { time: '2026-11-29T14:00', usAqi: 138, pm2_5: 45, ozone: 92, nitrogen_dioxide: 30 },
      { time: '2026-11-29T20:00', usAqi: 55, pm2_5: 14, ozone: 40, nitrogen_dioxide: 18 },
    ]);

    assert.equal(summary.validSampleCount, 3);
    assert.equal(summary.lowestAqiHour?.time, '2026-11-29T09:00');
    assert.equal(summary.highestAqiHour?.time, '2026-11-29T14:00');

    const empty = summarizeHourlyWindow([]);
    assert.equal(empty.validSampleCount, 0);
    assert.equal(empty.lowestAqiHour, null);
    assert.equal(empty.highestAqiHour, null);
  });
});

describe('formatting & ambientTheme helpers', () => {
  it('formats coordinates and handles invalid timestamps cleanly', () => {
    assert.equal(formatCoordinates(37.7749, -122.4194), '37.77°N, 122.42°W');
    assert.equal(formatCoordinates(-33.8688, 151.2093), '33.87°S, 151.21°E');
    assert.equal(formatShortHour('not-a-dateT09:30'), '09:30');
    assert.equal(formatClockTime('raw-label'), 'raw-label');
  });

  it('maps ambient theme tiers and validates stored alert preferences', () => {
    assert.match(getAmbientBackgroundTheme(null).wash, /sky/);
    assert.match(getAmbientBackgroundTheme(30).wash, /emerald/);
    assert.match(getAmbientBackgroundTheme(80).wash, /amber/);
    assert.match(getAmbientBackgroundTheme(135).wash, /orange/);
    assert.match(getAmbientBackgroundTheme(210).wash, /rose/);

    assert.deepEqual(parseStoredAlertPrefs(null), { enabled: false, threshold: 'below-moderate' });
    assert.deepEqual(parseStoredAlertPrefs('{bad json'), { enabled: false, threshold: 'below-moderate' });
    assert.deepEqual(
      parseStoredAlertPrefs('{"enabled":true,"threshold":"below-good"}'),
      { enabled: true, threshold: 'below-good' }
    );
    assert.deepEqual(
      parseStoredAlertPrefs('{"enabled":1,"threshold":"invalid"}'),
      { enabled: true, threshold: 'below-moderate' }
    );
  });
});
