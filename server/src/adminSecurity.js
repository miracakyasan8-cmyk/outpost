import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

export function passwordDigest(password, saltHex) {
  if (typeof password !== 'string' || !/^[\da-f]{32,128}$/i.test(saltHex ?? '') || saltHex.length % 2 !== 0) return null;
  return scryptSync(password, Buffer.from(saltHex, 'hex'), 32);
}

export function verifyPassword(candidate, expectedDigest, saltHex) {
  if (typeof candidate !== 'string' || !expectedDigest || !/^[\da-f]{32,128}$/i.test(saltHex ?? '') || saltHex.length % 2 !== 0) return false;
  const actual = passwordDigest(candidate, saltHex);
  return !!actual && expectedDigest.length === actual.length && timingSafeEqual(actual, expectedDigest);
}

export function createAdminToken(playerId, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: playerId, exp: Math.floor(now / 1000) + 20 * 60 })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function readAdminToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, supplied, ...rest] = token.split('.');
  if (!payload || !supplied || rest.length || payload.length > 512 || supplied.length > 128) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(supplied, 'base64url'); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!/^[0-9a-f-]{36}$/i.test(body.sub) || !Number.isInteger(body.exp) || body.exp <= Math.floor(now / 1000)) return null;
    return { playerId: body.sub, expiresAt: body.exp };
  } catch { return null; }
}

export function hashAddress(address, secret) {
  return createHmac('sha256', secret).update(String(address ?? 'unknown')).digest('hex');
}
