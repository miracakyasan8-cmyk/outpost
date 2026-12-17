import express from 'express';
import { AdminService } from './adminService.js';

function sendFailure(response, error) {
  const status = Number.isInteger(error?.status) ? error.status : 503;
  if (status >= 500) console.error('[admin]', error?.cause?.message ?? error?.message ?? 'Admin request failed');
  if (error?.retryAfter) response.setHeader('Retry-After', String(error.retryAfter));
  response.status(status).json({ error: error?.status ? error.message : 'Admin servisi şu an kullanılamıyor.' });
}

function allowedOrigins(env) {
  const configured = (env.ADMIN_CLIENT_ORIGINS ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  if (env.NODE_ENV !== 'production') configured.push('http://localhost:5173', 'http://127.0.0.1:5173');
  return new Set(configured);
}

function bearerToken(request) {
  const header = request.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_.-]{20,1024})$/.exec(header);
  return match?.[1] ?? null;
}

export function registerAdminApi(app, env = process.env, service = new AdminService(env)) {
  const origins = allowedOrigins(env);
  app.use('/admin', (request, response, next) => {
    const origin = request.get('origin');
    if (origin && !origins.has(origin)) return response.status(403).json({ error: 'İstek kaynağı reddedildi.' });
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      response.setHeader('Access-Control-Max-Age', '600');
    }
    if (request.method === 'OPTIONS') return response.sendStatus(204);
    next();
  });
  app.use('/admin', express.json({ limit: '8kb', type: 'application/json' }));

  app.post('/admin/login', async (request, response) => {
    try {
      const result = await service.login({
        password: request.body?.password,
        playerId: request.body?.playerId,
        profile: request.body?.profile,
        address: request.ip ?? request.socket.remoteAddress,
      });
      response.setHeader('Cache-Control', 'no-store');
      response.json(result);
    } catch (error) { sendFailure(response, error); }
  });

  app.use('/admin', (request, response, next) => {
    const session = service.verifyToken(bearerToken(request));
    if (!session) return response.status(401).json({ error: 'Admin oturumu geçersiz veya süresi dolmuş.' });
    request.adminSession = session;
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/admin/me', async (request, response) => {
    try { response.json({ profile: await service.getProfile(request.adminSession.playerId) }); }
    catch (error) { sendFailure(response, error); }
  });

  app.post('/admin/grant', async (request, response) => {
    try {
      const profile = await service.grant(
        request.adminSession.playerId,
        { type: request.body?.type, amount: request.body?.amount },
        request.ip ?? request.socket.remoteAddress,
      );
      response.json({ profile });
    } catch (error) { sendFailure(response, error); }
  });

  app.get('/admin/audit', async (request, response) => {
    try { response.json({ entries: await service.audit(request.adminSession.playerId) }); }
    catch (error) { sendFailure(response, error); }
  });

  return service;
}
