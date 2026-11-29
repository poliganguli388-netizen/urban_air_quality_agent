import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RequestHandler } from 'express';
import type { AuthRequest } from '../src/middleware/auth.ts';
import type { AiModelClient } from '../src/server/aiRoutes.ts';
import { createApp } from '../src/server/app.ts';

const SAMPLE_SNAPSHOT = {
  location: { name: 'Seattle', country: 'United States', latitude: 47.61, longitude: -122.33 },
  observedAt: '2026-11-29T12:00:00Z',
  source: 'open-meteo-live',
  usAqi: 68,
  europeanAqi: 34,
  category: 'Moderate',
  dominantPollutant: {
    key: 'pm2_5',
    label: 'Fine Particulate Matter',
    symbol: 'PM2.5',
    value: 18.2,
    unit: 'µg/m³',
  },
  pollutants: {
    pm2_5: 18.2,
    pm10: 25.0,
    ozone: 42.0,
    nitrogen_dioxide: 19.0,
    carbon_monoxide: 220,
    sulphur_dioxide: 3.2,
    dust: 4.0,
    uv_index: 2.0,
  },
  weather: { temperature: 11.4, humidity: 78, windSpeed: 9.5, windDirection: 195 },
  previousHourly: [],
  hourly: [
    { time: '2026-11-29T12:00:00Z', usAqi: 68, pm2_5: 18.2, ozone: 42, nitrogen_dioxide: 19 },
    { time: '2026-11-29T13:00:00Z', usAqi: 54, pm2_5: 14.0, ozone: 46, nitrogen_dioxide: 15 },
  ],
};

describe('Express API route contracts, security headers, and validation', () => {
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const app = createApp({ aiRateLimitMaxRequests: 4, aiRateLimitWindowMs: 60_000 });
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('sets hardened security headers and omits X-Frame-Options for iframe embedding', async () => {
    const res = await fetch(`${baseUrl}/api/geocode?q=a`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), payment=(), usb=()');
    assert.equal(res.headers.get('x-frame-options'), null);
    assert.equal(res.headers.get('x-powered-by'), null);

    const data = (await res.json()) as { results: unknown[] };
    assert.deepEqual(data.results, []);
  });

  it('rejects out-of-range coordinates on telemetry endpoints with HTTP 400', async () => {
    const aqRes = await fetch(`${baseUrl}/api/air-quality?lat=95&lon=10`);
    assert.equal(aqRes.status, 400);

    const revRes = await fetch(`${baseUrl}/api/reverse-geocode?lat=12&lon=181`);
    assert.equal(revRes.status, 400);
  });

  it('rejects invalid AI request payloads with HTTP 400 and enforces rate limits (HTTP 429)', async () => {
    const r1 = await fetch(`${baseUrl}/api/advisory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(r1.status, 400);

    const r2 = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '   ' }),
    });
    assert.equal(r2.status, 400);

    const r3 = await fetch(`${baseUrl}/api/evaluate-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt: '' }),
    });
    assert.equal(r3.status, 400);

    const r4 = await fetch(`${baseUrl}/api/search-alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationName: '' }),
    });
    assert.equal(r4.status, 400);

    const r5 = await fetch(`${baseUrl}/api/refine-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt: 'test' }),
    });
    assert.equal(r5.status, 429);
    assert.ok(Number(r5.headers.get('retry-after')) >= 1);
  });

  it('requires Firebase authentication on history and auth sync endpoints', async () => {
    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, { method: 'POST' });
    assert.equal(syncRes.status, 401);

    const logsRes = await fetch(`${baseUrl}/api/history/logs`);
    assert.equal(logsRes.status, 401);

    const benchRes = await fetch(`${baseUrl}/api/history/benchmarks`);
    assert.equal(benchRes.status, 401);
  });
});

describe('Express API route happy paths, caching, sanitization, and persistence', () => {
  let server: http.Server;
  let baseUrl = '';
  let originalFetch: typeof globalThis.fetch;
  let upstreamFetchCount = 0;

  before(async () => {
    originalFetch = globalThis.fetch;
    const mockAiClient: AiModelClient = {
      models: {
        generateContent: async (params: Record<string, unknown>) => {
          const contents = String(params.contents ?? '');
          if (params.config && (params.config as { tools?: unknown[] }).tools) {
            return {
              text: '- Mild coastal haze notice.',
              candidates: [
                {
                  groundingMetadata: {
                    groundingChunks: [
                      { web: { uri: 'https://epa.gov/airnow', title: 'EPA AirNow' } },
                      { web: { uri: 'javascript:alert(1)', title: 'Blocked XSS' } },
                      { web: { uri: 'data:text/html,xss', title: 'Blocked Data' } },
                    ],
                  },
                },
              ],
            };
          }
          if (contents.includes('strict judge')) {
            return {
              text: JSON.stringify({
                criteria: [
                  {
                    criterion: 'context_adherence',
                    label: 'Context Adherence',
                    score: 25,
                    maxScore: 25,
                    passed: true,
                    rationale: 'Matched AQI and demographic.',
                  },
                ],
                overallScore: 98,
                improvementTip: 'Strong adherence.',
              }),
            };
          }
          if (contents.includes('Refine the following')) {
            return { text: 'Refined Aura System Prompt v2' };
          }
          if (contents.includes('RESIDENT QUESTION:')) {
            return { text: 'Morning before 10:00 has cleaner air for a brisk walk.' };
          }
          if (contents.includes('Evaluate the following live telemetry')) {
            return { text: '### Advisory\nUse N95 during peak traffic.' };
          }
          return {
            text: JSON.stringify({
              summary: {
                locationAndScore: 'Seattle — US AQI 68',
                categoryName: 'Moderate',
                dominantPollutant: 'PM2.5 (18.2 µg/m³)',
                primaryRisk: 'Mild fine particle load',
              },
              outdoorAdvisory: {
                exerciseGuidance: 'Normal intensity acceptable.',
                bestTimeWindow: '13:00–16:00',
                commutingTip: 'Prefer tree-lined side streets.',
                maskRequirement: 'Optional for general public.',
              },
              indoorHacks: {
                ventilationAdvice: 'Cross-ventilate mid-afternoon.',
                ventilationWindow: '13:00–16:00',
                purificationAdvice: 'Run HEPA on low.',
              },
              sensitiveGroupAlerts: ['Monitor symptoms if asthmatic.'],
              missingDataNotes: [],
              disclaimer: 'Environmental guidance only.',
              markdown: '# Seattle Advisory',
            }),
          };
        },
      },
    };

    const fakeAuthMiddleware: RequestHandler = (req, _res, next) => {
      (req as AuthRequest).user = {
        uid: 'user-123',
        email: 'resident@aura.test',
        name: 'Test Resident',
        aud: 'aura-test',
        auth_time: 1700000000,
        exp: 1900000000,
        iat: 1700000000,
        iss: 'https://securetoken.google.com/aura-test',
        sub: 'user-123',
        firebase: {
          identities: {},
          sign_in_provider: 'google.com',
        },
      };
      next();
    };

    const storedLogs: Array<Record<string, unknown>> = [];
    const storedBenchmarks: Array<Record<string, unknown>> = [];

    const app = createApp({
      aiRateLimitMaxRequests: 20,
      aiClientProvider: () => mockAiClient,
      historyDeps: {
        authMiddleware: fakeAuthMiddleware,
        getOrCreateUser: async (uid, email, displayName, preferredDemographic) => ({
          id: 1,
          uid,
          email,
          displayName: displayName ?? null,
          preferredDemographic: preferredDemographic ?? 'general',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        listExposureLogsForUid: async () => storedLogs as never,
        createExposureLogForUid: async (_uid, _email, _name, payload) => {
          const row = { id: storedLogs.length + 1, ...payload, loggedAt: new Date() };
          storedLogs.push(row);
          return row as never;
        },
        deleteExposureLogForUid: async (_uid, id) => {
          const idx = storedLogs.findIndex((item) => item.id === id);
          if (idx === -1) return false;
          storedLogs.splice(idx, 1);
          return true;
        },
        listBenchmarkRunsForUid: async () => storedBenchmarks as never,
        createBenchmarkRunForUid: async (_uid, _email, _name, payload) => {
          const row = { id: storedBenchmarks.length + 1, ...payload, createdAt: new Date() };
          storedBenchmarks.push(row);
          return row as never;
        },
      },
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      upstreamFetchCount++;
      if (url.includes('geocoding-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            results: [
              { id: 101, name: 'Seattle', country: 'United States', latitude: 47.61, longitude: -122.33 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('bigdatacloud.net')) {
        return new Response(
          JSON.stringify({ city: 'Seattle', principalSubdivision: 'Washington', countryName: 'USA' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            current: {
              time: '2026-11-29T12:00',
              us_aqi: 68,
              european_aqi: 34,
              pm2_5: 18.2,
              pm10: 25.0,
              ozone: 42.0,
              nitrogen_dioxide: 19.0,
            },
            hourly: {
              time: ['2026-11-29T12:00', '2026-11-29T13:00'],
              us_aqi: [68, 54],
              pm2_5: [18.2, 14.0],
              ozone: [42.0, 46.0],
              nitrogen_dioxide: [19.0, 15.0],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return new Response(
          JSON.stringify({
            current: { temperature_2m: 11.4, relative_humidity_2m: 78, wind_speed_10m: 9.5, wind_direction_10m: 195 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof globalThis.fetch;
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves geocode, reverse-geocode, and cached air-quality snapshots cleanly', async () => {
    upstreamFetchCount = 0;
    const geoRes = await fetch(`${baseUrl}/api/geocode?q=Seattle`);
    assert.equal(geoRes.status, 200);
    const geoJson = (await geoRes.json()) as { results: Array<{ name: string }> };
    assert.equal(geoJson.results[0].name, 'Seattle');

    const revRes = await fetch(`${baseUrl}/api/reverse-geocode?lat=47.61&lon=-122.33`);
    assert.equal(revRes.status, 200);
    const revJson = (await revRes.json()) as { name: string };
    assert.equal(revJson.name, 'Seattle');

    const beforeAq = upstreamFetchCount;
    const aq1 = await fetch(`${baseUrl}/api/air-quality?lat=47.61&lon=-122.33&name=Seattle`);
    assert.equal(aq1.status, 200);
    const afterFirstAq = upstreamFetchCount;
    assert.equal(afterFirstAq - beforeAq, 2);

    const aq2 = await fetch(`${baseUrl}/api/air-quality?lat=47.61&lon=-122.33&name=Seattle`);
    assert.equal(aq2.status, 200);
    assert.equal(upstreamFetchCount, afterFirstAq, 'Second call should hit in-memory TTL cache');
  });

  it('handles AI advisory, chat, evaluation, refinement, and URL-sanitized grounded search', async () => {
    const advRes = await fetch(`${baseUrl}/api/advisory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ airQuality: SAMPLE_SNAPSHOT, demographic: 'athlete', activity: '5k run' }),
    });
    assert.equal(advRes.status, 200);
    const advJson = (await advRes.json()) as { summary: { categoryName: string }; model: string };
    assert.equal(advJson.summary.categoryName, 'Moderate');
    assert.ok(advJson.model);

    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ airQuality: SAMPLE_SNAPSHOT, question: 'Best time to walk?' }),
    });
    assert.equal(chatRes.status, 200);
    const chatJson = (await chatRes.json()) as { reply: string };
    assert.match(chatJson.reply, /10:00/);

    const evalRes = await fetch(`${baseUrl}/api/evaluate-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemPrompt: 'Follow Challenge 6 guidelines carefully.',
        airQuality: SAMPLE_SNAPSHOT,
        demographic: 'asthma',
      }),
    });
    assert.equal(evalRes.status, 200);
    const evalJson = (await evalRes.json()) as { overallScore: number };
    assert.equal(evalJson.overallScore, 98);

    const refineRes = await fetch(`${baseUrl}/api/refine-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt: 'Base prompt' }),
    });
    assert.equal(refineRes.status, 200);
    const refineJson = (await refineRes.json()) as { refinedPrompt: string };
    assert.equal(refineJson.refinedPrompt, 'Refined Aura System Prompt v2');

    const searchRes = await fetch(`${baseUrl}/api/search-alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationName: 'Seattle', usAqi: 68 }),
    });
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as { sources: Array<{ uri: string }> };
    assert.equal(searchJson.sources.length, 1);
    assert.equal(searchJson.sources[0].uri, 'https://epa.gov/airnow');
  });

  it('persists and validates authenticated exposure logs, benchmarks, and auth sync', async () => {
    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Test Resident', preferredDemographic: 'seniors' }),
    });
    assert.equal(syncRes.status, 200);

    const badLogRes = await fetch(`${baseUrl}/api/history/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cityName: 'Seattle', latitude: 999, longitude: 0 }),
    });
    assert.equal(badLogRes.status, 400);

    const createLogRes = await fetch(`${baseUrl}/api/history/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cityName: 'Seattle',
        latitude: 47.61,
        longitude: -122.33,
        usAqi: 68,
        category: 'Moderate',
        dominantPollutant: 'PM2.5',
      }),
    });
    assert.equal(createLogRes.status, 201);

    const listLogsRes = await fetch(`${baseUrl}/api/history/logs`);
    assert.equal(listLogsRes.status, 200);
    const listLogsJson = (await listLogsRes.json()) as { logs: Array<{ id: number }> };
    assert.equal(listLogsJson.logs.length, 1);

    const badDel = await fetch(`${baseUrl}/api/history/logs/abc`, { method: 'DELETE' });
    assert.equal(badDel.status, 400);

    const okDel = await fetch(`${baseUrl}/api/history/logs/${listLogsJson.logs[0].id}`, {
      method: 'DELETE',
    });
    assert.equal(okDel.status, 200);
    assert.deepEqual(await okDel.json(), { deleted: true });

    const badBench = await fetch(`${baseUrl}/api/history/benchmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promptTitle: 'Suite', averageScore: 95, totalCases: 5, passedCases: 9 }),
    });
    assert.equal(badBench.status, 400);

    const okBench = await fetch(`${baseUrl}/api/history/benchmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promptTitle: 'Suite', averageScore: 96, totalCases: 5, passedCases: 5 }),
    });
    assert.equal(okBench.status, 201);

    const listBench = await fetch(`${baseUrl}/api/history/benchmarks`);
    assert.equal(listBench.status, 200);
    const listBenchJson = (await listBench.json()) as { runs: unknown[] };
    assert.equal(listBenchJson.runs.length, 1);
  });
});
