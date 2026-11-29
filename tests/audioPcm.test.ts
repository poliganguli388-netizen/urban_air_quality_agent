import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { base64Pcm16ToFloat32, float32ToPcm16Base64 } from '../src/utils/audioPcm.ts';

describe('audioPcm PCM16 base64 encoding', () => {
  it('roundtrips Float32 samples through PCM16 base64 with 16-bit fidelity', () => {
    const input = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
    const encoded = float32ToPcm16Base64(input);
    const decoded = base64Pcm16ToFloat32(encoded);

    assert.equal(decoded.length, input.length);
    for (let i = 0; i < input.length; i++) {
      assert.ok(Math.abs(decoded[i] - input[i]) < 0.001, `Sample ${i} drifted too far`);
    }
  });

  it('clamps out-of-range float samples to [-1, 1] and supports empty buffers', () => {
    const clipped = float32ToPcm16Base64(new Float32Array([2.5, -3.0]));
    const decoded = base64Pcm16ToFloat32(clipped);
    assert.ok(decoded[0] <= 1 && decoded[0] > 0.99);
    assert.equal(decoded[1], -1);

    const empty = float32ToPcm16Base64(new Float32Array(0));
    assert.equal(base64Pcm16ToFloat32(empty).length, 0);
  });
});
