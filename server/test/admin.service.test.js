import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordDigest } from '../src/adminSecurity.js';
import { AdminService } from '../src/adminService.js';

class MemoryPostgres {
  profiles = new Map();
  audits = [];
  attempts = new Map();

  async query(sql, values = []) {
    if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX')) return { rows: [] };
    if (sql.includes('FROM outpost_admin_profiles WHERE player_id=$1')) {
      const player = this.profiles.get(values[0]);
      return { rows: player ? [{ player_name: player.name, credits: String(player.credits), xp: player.xp }] : [] };
    }
    if (sql.includes('FROM outpost_admin_audit')) {
      return { rows: this.audits.filter(entry => entry.subject_id === values[0]).slice(-20).reverse().map(entry => ({
        id: String(entry.id), action: entry.action, amount: entry.amount === null ? null : String(entry.amount),
        before_state: entry.before, after_state: entry.after, created_at: entry.createdAt,
      })) };
    }
    throw new Error(`Unhandled pool query: ${sql}`);
  }

  async connect() {
    return {
      query: async (sql, values = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
        if (sql.includes('INSERT INTO outpost_admin_login_attempts')) {
          if (!this.attempts.has(values[0])) this.attempts.set(values[0], { attempts: 0, window_started_at: new Date(), locked_until: null });
          return { rows: [] };
        }
        if (sql.includes('SELECT attempts, window_started_at, locked_until')) return { rows: [this.attempts.get(values[0])] };
        if (sql.includes('UPDATE outpost_admin_login_attempts')) {
          this.attempts.set(values[0], { attempts: values[1], window_started_at: values[2], locked_until: values[3] });
          return { rows: [] };
        }
        if (sql.includes('DELETE FROM outpost_admin_login_attempts')) { this.attempts.delete(values[0]); return { rows: [] }; }
        if (sql.includes('INSERT INTO outpost_admin_profiles')) {
          const [id, name, credits, xp] = values;
          const previous = this.profiles.get(id);
          const player = {
            name,
            credits: Math.max(previous?.credits ?? 0, Number(credits)),
            xp: Math.max(previous?.xp ?? 0, Number(xp)),
          };
          this.profiles.set(id, player);
          return { rows: [{ player_name: player.name, credits: String(player.credits), xp: player.xp }] };
        }
        if (sql.includes("INSERT INTO outpost_admin_audit") && sql.includes("'login'")) {
          this.addAudit(values[0], 'login', null, null, null);
          return { rows: [] };
        }
        if (sql.includes('SELECT player_name, credits::text AS credits, xp FROM outpost_admin_profiles')) {
          const player = this.profiles.get(values[0]);
          return { rows: player ? [{ player_name: player.name, credits: String(player.credits), xp: player.xp }] : [] };
        }
        if (sql.includes('UPDATE outpost_admin_profiles SET credits=$2, xp=$3')) {
          const player = this.profiles.get(values[0]);
          Object.assign(player, { credits: Number(values[1]), xp: Number(values[2]) });
          return { rows: [{ player_name: player.name, credits: String(player.credits), xp: player.xp }] };
        }
        if (sql.includes('INSERT INTO outpost_admin_audit')) {
          this.addAudit(values[0], values[1], Number(values[2]), JSON.parse(values[3]), JSON.parse(values[4]));
          return { rows: [] };
        }
        throw new Error(`Unhandled client query: ${sql}`);
      },
      release() {},
    };
  }

  addAudit(playerId, action, amount, before, after) {
    this.audits.push({ id: this.audits.length + 1, subject_id: playerId, action, amount, before, after, createdAt: new Date() });
  }
}

test('admin grants persist credits, XP, level and audit history across service instances', async () => {
  const salt = 'a'.repeat(64);
  const env = {
    DATABASE_URL: 'postgres://memory.test/outpost',
    ADMIN_PASSWORD: 'test-only-secret',
    ADMIN_PASSWORD_SALT: salt,
    ADMIN_SESSION_SECRET: 'session-secret-for-admin-unit-test-abcdef',
  };
  const database = new MemoryPostgres();
  const service = new AdminService(env, database);
  const playerId = '54b7059e-66bd-4b53-bbb0-64357bc9f155';
  const session = await service.login({
    password: 'test-only-secret', playerId, address: '127.0.0.1',
    profile: { name: 'Kuzgun', credits: 2500, xp: 0 },
  });
  assert.equal(session.profile.admin, true);
  assert.equal(session.profile.credits, 2500);

  await service.grant(playerId, { type: 'credits', amount: 12000 }, '127.0.0.1');
  await service.grant(playerId, { type: 'xp', amount: 1250 }, '127.0.0.1');
  const levelProfile = await service.grant(playerId, { type: 'level', amount: 8 }, '127.0.0.1');
  assert.equal(levelProfile.level, 8);
  assert.equal(levelProfile.xp, 3500);

  const afterRestart = new AdminService(env, database);
  const relogin = await afterRestart.login({
    password: 'test-only-secret', playerId, address: '127.0.0.1',
    profile: { name: 'Kuzgun', credits: 2500, xp: 0 },
  });
  assert.equal(relogin.profile.credits, 14500);
  assert.equal(relogin.profile.xp, 3500);
  assert.equal(relogin.profile.level, 8);
  const history = await afterRestart.audit(playerId);
  assert.deepEqual(history.map(entry => entry.action), ['login', 'level', 'xp', 'credits', 'login']);
  assert.equal(history.find(entry => entry.action === 'credits').amount, 12000);
  assert.equal(passwordDigest('test-only-secret', salt).length, 32);
});
