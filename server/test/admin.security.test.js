import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminToken, passwordDigest, readAdminToken, verifyPassword } from '../src/adminSecurity.js';

const salt = '0123456789abcdef'.repeat(4);
const playerId = '4cf675d9-bd01-46d1-8874-8e9bb27017fc';

test('admin password digest accepts the configured value and rejects a mismatch', () => {
  const digest = passwordDigest('test-only-secret', salt);
  assert.ok(Buffer.isBuffer(digest));
  assert.equal(verifyPassword('test-only-secret', digest, salt), true);
  assert.equal(verifyPassword('wrong-secret', digest, salt), false);
  assert.equal(passwordDigest('test-only-secret', 'bad-salt'), null);
});

test('signed admin session expires and tampered tokens are rejected', () => {
  const secret = 'unit-test-signing-secret-with-adequate-length';
  const now = Date.UTC(2026, 0, 1);
  const token = createAdminToken(playerId, secret, now);
  assert.deepEqual(readAdminToken(token, secret, now)?.playerId, playerId);
  assert.equal(readAdminToken(token, 'a-different-signing-secret'), null);
  assert.equal(readAdminToken(`${token}x`, secret, now), null);
  assert.equal(readAdminToken(token, secret, now + 21 * 60_000), null);
});
