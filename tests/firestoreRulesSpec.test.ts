import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DIRTY_DOZEN_CASES } from '../firestore.rules.test.ts';

test('DIRTY_DOZEN_CASES covers all 12 core negative security scenarios', () => {
  assert.equal(DIRTY_DOZEN_CASES.length, 12);
  const ids = new Set(DIRTY_DOZEN_CASES.map((c) => c.id));
  assert.equal(ids.size, 12);
  for (const entry of DIRTY_DOZEN_CASES) {
    assert.equal(entry.expected, 'PERMISSION_DENIED');
    assert.ok(entry.path.startsWith('/users/'));
  }
});

test('firestore.rules enforces default deny, email verification, strict keys, and timestamp locks', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesSource = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rulesSource, /match \/\s*\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /hasTrustedParent\(userId\)/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesSource, /customPrompt\.size\(\) <= 12000/);
  assert.match(rulesSource, /data\.latitude >= -90 && data\.latitude <= 90/);
});
