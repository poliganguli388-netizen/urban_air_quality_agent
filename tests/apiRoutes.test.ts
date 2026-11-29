import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/server/app.ts';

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
    // 1..4 consume the 4-request test window via validation errors before rate limiter triggers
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

    // 5th request exceeds maxRequests=4 and triggers HTTP 429 + Retry-After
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
