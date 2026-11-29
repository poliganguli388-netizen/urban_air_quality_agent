import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SlidingWindowRateLimiter, TtlCache } from '../src/server/cacheAndRateLimit.ts';
import { isSameOriginUpgrade } from '../src/server/liveVoiceWs.ts';

describe('TtlCache', () => {
  it('returns stored values before expiration and evicts oldest entries past maxEntries', () => {
    const cache = new TtlCache<string>(2);
    cache.set('k1', 'v1', 5000);
    cache.set('k2', 'v2', 5000);
    assert.equal(cache.get('k1'), 'v1');
    assert.equal(cache.size, 2);

    // Updating an existing key should not evict another entry prematurely
    cache.set('k2', 'v2-updated', 5000);
    assert.equal(cache.size, 2);
    assert.equal(cache.get('k1'), 'v1');

    // Adding a third key evicts the oldest key ('k1')
    cache.set('k3', 'v3', 5000);
    assert.equal(cache.get('k1'), undefined);
    assert.equal(cache.get('k2'), 'v2-updated');
    assert.equal(cache.get('k3'), 'v3');
  });

  it('expires entries once TTL elapses', async () => {
    const cache = new TtlCache<number>(10);
    cache.set('short', 42, 15);
    assert.equal(cache.get('short'), 42);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(cache.get('short'), undefined);
  });
});

describe('SlidingWindowRateLimiter', () => {
  it('enforces maxRequests inside window and resets once timestamps age out', () => {
    const limiter = new SlidingWindowRateLimiter(10_000, 3);
    const t0 = 1_000_000;

    assert.equal(limiter.check('1.2.3.4', t0).allowed, true);
    assert.equal(limiter.check('1.2.3.4', t0 + 1000).allowed, true);
    assert.equal(limiter.check('1.2.3.4', t0 + 2000).allowed, true);

    const blocked = limiter.check('1.2.3.4', t0 + 3000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 7);

    // Other clients remain unaffected
    assert.equal(limiter.check('5.6.7.8', t0 + 3000).allowed, true);

    // Once window passes t0 + 10_000, request slot opens again
    const recovered = limiter.check('1.2.3.4', t0 + 10_500);
    assert.equal(recovered.allowed, true);
  });
});

describe('isSameOriginUpgrade', () => {
  it('allows matching host origins and blocks mismatched or invalid origins', () => {
    assert.equal(isSameOriginUpgrade('https://aura.example.com', 'aura.example.com'), true);
    assert.equal(isSameOriginUpgrade('http://localhost:3000', 'localhost:3000'), true);
    assert.equal(isSameOriginUpgrade(undefined, 'localhost:3000'), true);
    assert.equal(isSameOriginUpgrade('https://evil.example.com', 'aura.example.com'), false);
    assert.equal(isSameOriginUpgrade('not-a-valid-url', 'aura.example.com'), false);
  });
});
