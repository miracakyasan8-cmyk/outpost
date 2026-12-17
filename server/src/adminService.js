import { Pool } from 'pg';
import { createAdminToken, hashAddress, passwordDigest, readAdminToken, verifyPassword } from './adminSecurity.js';

export const ADMIN_LEVEL_CAP = 100;
export const ADMIN_XP_CAP = ADMIN_LEVEL_CAP * 500 - 1;
const CREDITS_GRANT_CAP = 1_000_000;
const XP_GRANT_CAP = 10_000;
const MAX_CREDITS = Number.MAX_SAFE_INTEGER;

function failure(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function safeInteger(value, fallback = 0) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function normalizeProfile(row) {
  return {
    name: row.player_name,
    credits: Number(row.credits),
    xp: Number(row.xp),
    level: 1 + Math.floor(Number(row.xp) / 500),
    admin: true,
  };
}

export class AdminService {
  constructor(env = process.env, pool = null) {
    this.env = env;
    this.readyPromise = null;
    this.passwordHash = passwordDigest(env.ADMIN_PASSWORD ?? '', env.ADMIN_PASSWORD_SALT ?? '');
    this.configured = !!(
      env.DATABASE_URL
      && env.ADMIN_PASSWORD
      && this.passwordHash
      && typeof env.ADMIN_SESSION_SECRET === 'string'
      && Buffer.byteLength(env.ADMIN_SESSION_SECRET) >= 32
    );
    this.pool = pool ?? (this.configured ? new Pool({
      connectionString: env.DATABASE_URL,
      max: 4,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30_000,
      ...(env.PGSSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
    }) : null);
  }

  async ensureReady() {
    if (!this.configured || !this.pool) throw failure(503, 'Admin servisi henüz yapılandırılmamış.');
    if (!this.readyPromise) {
      this.readyPromise = this.pool.query(`
        CREATE TABLE IF NOT EXISTS outpost_admin_profiles (
          player_id UUID PRIMARY KEY,
          player_name VARCHAR(16) NOT NULL,
          credits BIGINT NOT NULL DEFAULT 0 CHECK (credits >= 0),
          xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0 AND xp <= ${ADMIN_XP_CAP}),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS outpost_admin_audit (
          id BIGSERIAL PRIMARY KEY,
          actor_id UUID NOT NULL,
          subject_id UUID NOT NULL,
          action VARCHAR(16) NOT NULL,
          amount BIGINT,
          before_state JSONB,
          after_state JSONB,
          ip_hash CHAR(64),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS outpost_admin_audit_subject_created_idx
          ON outpost_admin_audit(subject_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS outpost_admin_login_attempts (
          ip_hash CHAR(64) PRIMARY KEY,
          attempts SMALLINT NOT NULL DEFAULT 0,
          window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          locked_until TIMESTAMPTZ
        );
      `).then(() => true).catch(error => {
        this.readyPromise = null;
        throw failure(503, 'Admin veritabanına şu an ulaşılamıyor.', { cause: error });
      });
    }
    await this.readyPromise;
  }

  tokenFor(playerId) {
    return createAdminToken(playerId, this.env.ADMIN_SESSION_SECRET);
  }

  verifyToken(token) {
    if (!this.configured) return null;
    return readAdminToken(token, this.env.ADMIN_SESSION_SECRET);
  }

  async login({ password, playerId, profile = {}, address }) {
    await this.ensureReady();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(playerId ?? '')) {
      throw failure(400, 'Oyuncu profili geçersiz.');
    }
    const ipHash = hashAddress(address, this.env.ADMIN_SESSION_SECRET);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO outpost_admin_login_attempts(ip_hash) VALUES($1) ON CONFLICT(ip_hash) DO NOTHING`,
        [ipHash],
      );
      const attemptResult = await client.query(
        'SELECT attempts, window_started_at, locked_until FROM outpost_admin_login_attempts WHERE ip_hash=$1 FOR UPDATE',
        [ipHash],
      );
      const attempt = attemptResult.rows[0];
      if (attempt.locked_until && new Date(attempt.locked_until).getTime() > Date.now()) {
        const retryAfter = Math.max(1, Math.ceil((new Date(attempt.locked_until).getTime() - Date.now()) / 1000));
        await client.query('COMMIT');
        throw failure(429, 'Çok sayıda başarısız deneme. Bir süre sonra tekrar dene.', { retryAfter });
      }

      const expired = Date.now() - new Date(attempt.window_started_at).getTime() > 15 * 60_000;
      const attempts = expired ? 0 : Number(attempt.attempts);
      if (!verifyPassword(password, this.passwordHash, this.env.ADMIN_PASSWORD_SALT)) {
        const nextAttempts = attempts + 1;
        const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60_000) : null;
        await client.query(
          `UPDATE outpost_admin_login_attempts SET attempts=$2, window_started_at=$3, locked_until=$4 WHERE ip_hash=$1`,
          [ipHash, nextAttempts, expired ? new Date() : attempt.window_started_at, lockedUntil],
        );
        await client.query('COMMIT');
        if (lockedUntil) throw failure(429, 'Çok sayıda başarısız deneme. Bir süre sonra tekrar dene.', { retryAfter: 900 });
        throw failure(401, 'Giriş reddedildi.');
      }

      await client.query('DELETE FROM outpost_admin_login_attempts WHERE ip_hash=$1', [ipHash]);
      const name = typeof profile.name === 'string'
        ? profile.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16) || 'Oyuncu'
        : 'Oyuncu';
      const credits = safeInteger(profile.credits);
      const xp = Math.min(ADMIN_XP_CAP, safeInteger(profile.xp));
      const saved = await client.query(
        `INSERT INTO outpost_admin_profiles(player_id, player_name, credits, xp)
         VALUES($1, $2, $3, $4)
         ON CONFLICT(player_id) DO UPDATE SET
           player_name=EXCLUDED.player_name,
           credits=GREATEST(outpost_admin_profiles.credits, EXCLUDED.credits),
           xp=LEAST(${ADMIN_XP_CAP}, GREATEST(outpost_admin_profiles.xp, EXCLUDED.xp)),
           updated_at=now()
         RETURNING player_name, credits::text AS credits, xp`,
        [playerId, name, credits, xp],
      );
      await client.query(
        `INSERT INTO outpost_admin_audit(actor_id, subject_id, action, ip_hash)
         VALUES($1, $1, 'login', $2)`,
        [playerId, ipHash],
      );
      await client.query('COMMIT');
      return { token: this.tokenFor(playerId), profile: normalizeProfile(saved.rows[0]) };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch {}
      if (error.status) throw error;
      throw failure(503, 'Admin isteği tamamlanamadı.', { cause: error });
    } finally {
      client.release();
    }
  }

  async getProfile(playerId) {
    await this.ensureReady();
    const result = await this.pool.query(
      `SELECT player_name, credits::text AS credits, xp FROM outpost_admin_profiles WHERE player_id=$1`,
      [playerId],
    );
    if (!result.rows[0]) throw failure(404, 'Admin profili bulunamadı.');
    return normalizeProfile(result.rows[0]);
  }

  async grant(playerId, { type, amount }, address) {
    await this.ensureReady();
    if (!['credits', 'xp', 'level'].includes(type) || !Number.isSafeInteger(amount) || amount < 1) {
      throw failure(400, 'Girilen miktar geçersiz.');
    }
    if (type === 'credits' && amount > CREDITS_GRANT_CAP) throw failure(400, 'Tek işlemde en fazla 1.000.000 kredi eklenebilir.');
    if (type === 'xp' && amount > XP_GRANT_CAP) throw failure(400, 'Tek işlemde en fazla 10.000 XP eklenebilir.');
    if (type === 'level' && amount > ADMIN_LEVEL_CAP) throw failure(400, `Seviye 1–${ADMIN_LEVEL_CAP} aralığında olmalı.`);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        `SELECT player_name, credits::text AS credits, xp FROM outpost_admin_profiles WHERE player_id=$1 FOR UPDATE`,
        [playerId],
      );
      if (!current.rows[0]) throw failure(404, 'Admin profili bulunamadı.');
      const old = normalizeProfile(current.rows[0]);
      let credits = old.credits;
      let xp = old.xp;
      if (type === 'credits') {
        if (credits > MAX_CREDITS - amount) throw failure(400, 'Bakiye güvenli sayı sınırını aşar.');
        credits += amount;
      } else if (type === 'xp') {
        xp = Math.min(ADMIN_XP_CAP, xp + amount);
      } else {
        xp = (amount - 1) * 500;
      }
      const saved = await client.query(
        `UPDATE outpost_admin_profiles SET credits=$2, xp=$3, updated_at=now()
         WHERE player_id=$1 RETURNING player_name, credits::text AS credits, xp`,
        [playerId, credits, xp],
      );
      const updated = normalizeProfile(saved.rows[0]);
      await client.query(
        `INSERT INTO outpost_admin_audit(actor_id, subject_id, action, amount, before_state, after_state, ip_hash)
         VALUES($1, $1, $2, $3, $4::jsonb, $5::jsonb, $6)`,
        [playerId, type, amount, JSON.stringify({ credits: old.credits, xp: old.xp }), JSON.stringify({ credits: updated.credits, xp: updated.xp }), hashAddress(address, this.env.ADMIN_SESSION_SECRET)],
      );
      await client.query('COMMIT');
      return updated;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch {}
      if (error.status) throw error;
      throw failure(503, 'Admin işlemi kaydedilemedi.', { cause: error });
    } finally {
      client.release();
    }
  }

  async audit(playerId) {
    await this.ensureReady();
    const result = await this.pool.query(
      `SELECT id::text, action, amount::text, before_state, after_state, created_at
       FROM outpost_admin_audit WHERE subject_id=$1 ORDER BY id DESC LIMIT 20`,
      [playerId],
    );
    return result.rows.map(row => ({
      id: row.id,
      action: row.action,
      amount: row.amount === null ? null : Number(row.amount),
      before: row.before_state,
      after: row.after_state,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async close() { await this.pool?.end(); }
}
