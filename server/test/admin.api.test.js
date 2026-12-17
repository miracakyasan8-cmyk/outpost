import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { registerAdminApi } from '../src/adminApi.js';

test('admin HTTP routes reject unverified callers and authorize only signed sessions', async () => {
  const profile = { name: 'Kuzgun', credits: 2500, xp: 0, level: 1, admin: true };
  const service = {
    verifyToken: token => token === 'test-session-token-for-admin' ? { playerId: 'test-player' } : null,
    login: async ({ password }) => password === 'test-only-secret'
      ? { token: 'test-session-token-for-admin', profile }
      : Promise.reject(Object.assign(new Error('Giriş reddedildi.'), { status: 401 })),
    getProfile: async () => profile,
    grant: async (_id, request) => ({ ...profile, credits: profile.credits + (request.type === 'credits' ? request.amount : 0) }),
    audit: async () => [],
  };
  const app = express();
  registerAdminApi(app, { NODE_ENV: 'test', ADMIN_CLIENT_ORIGINS: 'http://game.test' }, service);
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin: 'http://game.test', 'Content-Type': 'application/json' };
  try {
    const wrongOrigin = await fetch(`${base}/admin/login`, { method: 'POST', headers: { ...headers, Origin: 'http://other.test' }, body: '{}' });
    assert.equal(wrongOrigin.status, 403);
    const anonymous = await fetch(`${base}/admin/me`, { headers });
    assert.equal(anonymous.status, 401);
    const denied = await fetch(`${base}/admin/login`, { method: 'POST', headers, body: JSON.stringify({ password: 'wrong' }) });
    assert.equal(denied.status, 401);
    const login = await fetch(`${base}/admin/login`, { method: 'POST', headers, body: JSON.stringify({ password: 'test-only-secret' }) });
    assert.equal(login.status, 200);
    const session = await login.json();
    assert.equal(session.token, 'test-session-token-for-admin');
    const authorized = await fetch(`${base}/admin/me`, { headers: { ...headers, Authorization: `Bearer ${session.token}` } });
    assert.equal((await authorized.json()).profile.name, 'Kuzgun');
    const grant = await fetch(`${base}/admin/grant`, {
      method: 'POST', headers: { ...headers, Authorization: `Bearer ${session.token}` },
      body: JSON.stringify({ type: 'credits', amount: 50 }),
    });
    assert.equal((await grant.json()).profile.credits, 2550);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
