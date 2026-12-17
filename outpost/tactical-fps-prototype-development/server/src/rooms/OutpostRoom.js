import { Room } from '@colyseus/core';
import { randomInt, randomUUID } from 'node:crypto';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 10;
const TEAMS = ['T', 'CT'];
const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'];
const STYLES = ['aggressive', 'defensive', 'balanced', 'tactical'];
const AVATARS = ['raven', 'viper', 'aegis', 'falcon', 'ghost', 'anvil', 'spectre', 'crown'];
const activeCodes = new Set();
const clampText = (value, length, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, length) : fallback;
const safeCode = value => typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';

export function generateRoomCode() {
  return Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
}

export class OutpostRoom extends Room {
  maxClients = MAX_PLAYERS;
  autoDispose = true;
  players = new Map();
  bots = [];
  started = false;
  hostId = null;
  roomCode = '';
  settings = { difficulty: 'medium', style: 'tactical' };

  onCreate(options) {
    this.roomCode = safeCode(options.code);
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(this.roomCode)) throw new Error('Geçersiz oda kodu.');
    if (activeCodes.has(this.roomCode)) throw new Error('Bu oda kodu şu anda kullanımda.');
    activeCodes.add(this.roomCode);
    this.setMetadata({ code: this.roomCode });
    this.setSimulationInterval(() => this.broadcast('heartbeat', { at: Date.now() }), 1000);
    this.onMessage('ready', (client, payload) => {
      const player = this.players.get(client.sessionId);
      if (player && !this.started) { player.ready = !!payload?.ready; this.publishLobby(); }
    });
    this.onMessage('team', (client, payload) => this.moveTeam(client, payload?.team));
    this.onMessage('host:move', (client, payload) => this.hostMove(client, payload));
    this.onMessage('host:kick', (client, payload) => this.hostKick(client, payload?.playerId));
    this.onMessage('host:bots', (client, payload) => this.hostBots(client, payload));
    this.onMessage('host:start', client => this.startMatch(client));
    this.onMessage('input', (client, payload) => this.receiveInput(client, payload));
    this.onMessage('world', (client, payload) => this.receiveWorld(client, payload));
  }

  onJoin(client, options) {
    if (this.started) throw new Error('Maç başlamış; yeni oyuncu alınmıyor.');
    if (this.players.size >= MAX_PLAYERS) throw new Error('Oda dolu.');
    const profile = options?.profile ?? {};
    const requested = TEAMS.includes(profile.team) ? profile.team : 'T';
    const team = this.teamCounts()[requested] < 5 ? requested : requested === 'T' ? 'CT' : 'T';
    if (this.teamCounts()[team] >= 5) throw new Error('Takımlar dolu.');
    const player = {
      id: client.sessionId,
      name: clampText(profile.name, 16, 'Oyuncu'),
      avatar: AVATARS.includes(profile.avatar) ? profile.avatar : 'raven',
      level: Number.isFinite(profile.level) ? Math.max(1, Math.min(999, Math.floor(profile.level))) : 1,
      team,
      ready: false,
      connected: true,
      isHost: false,
    };
    if (!this.hostId) { this.hostId = client.sessionId; player.isHost = true; }
    this.players.set(client.sessionId, player);
    this.publishLobby();
  }

  onDrop(client) {
    const player = this.players.get(client.sessionId);
    if (player) { player.connected = false; this.publishLobby(); }
    this.allowReconnection(client, 30).catch(() => this.removePlayer(client.sessionId));
  }

  onReconnect(client) {
    const player = this.players.get(client.sessionId);
    if (player) { player.connected = true; this.publishLobby(); }
  }

  onLeave(client, consented) {
    if (consented) this.removePlayer(client.sessionId);
  }

  teamCounts() {
    const counts = { T: 0, CT: 0 };
    for (const player of this.players.values()) counts[player.team]++;
    for (const bot of this.bots) counts[bot.team]++;
    return counts;
  }

  moveTeam(client, team) {
    const player = this.players.get(client.sessionId);
    if (!player || this.started || !TEAMS.includes(team)) return;
    const counts = this.teamCounts();
    if (counts[team] >= 5) return client.send('error', { message: 'Bu takım dolu.' });
    player.team = team;
    player.ready = false;
    this.publishLobby();
  }

  hostMove(client, { playerId, team } = {}) {
    if (client.sessionId !== this.hostId || this.started || !TEAMS.includes(team)) return;
    const player = this.players.get(playerId);
    if (!player || player.isHost) return;
    const counts = this.teamCounts();
    if (counts[team] >= 5) return client.send('error', { message: 'Hedef takım dolu.' });
    player.team = team; player.ready = false; this.publishLobby();
  }

  hostKick(client, playerId) {
    if (client.sessionId !== this.hostId || this.started || playerId === this.hostId) return;
    const target = this.clients.find(entry => entry.sessionId === playerId);
    if (target) target.leave(4004, 'Host tarafından çıkarıldın.');
  }

  hostBots(client, { team, count, difficulty, style } = {}) {
    if (client.sessionId !== this.hostId || this.started || !TEAMS.includes(team)) return;
    if (difficulty && DIFFICULTIES.includes(difficulty)) this.settings.difficulty = difficulty;
    if (style && STYLES.includes(style)) this.settings.style = style;
    const playersOnTeam = [...this.players.values()].filter(player => player.team === team).length;
    const allowed = Math.max(0, Math.min(5 - playersOnTeam, Number.isInteger(count) ? count : 0));
    this.bots = this.bots.filter(bot => bot.team !== team);
    for (let i = 0; i < allowed; i++) this.bots.push({ id: `bot-${team}-${i + 1}`, name: `Bot ${i + 1}`, team, difficulty: this.settings.difficulty, style: this.settings.style });
    this.publishLobby();
  }

  startMatch(client) {
    if (client.sessionId !== this.hostId || this.started) return;
    const counts = this.teamCounts();
    if (counts.T !== 5 || counts.CT !== 5) return client.send('error', { message: 'Başlamak için iki takımı da 5 oyuncu/bot ile doldur.' });
    this.started = true;
    const seed = randomUUID();
    this.broadcast('match:start', { seed, settings: this.settings, bots: this.bots, startedAt: Date.now() });
    this.publishLobby();
  }

  receiveInput(client, payload) {
    if (!this.started || !this.players.has(client.sessionId) || !payload || typeof payload !== 'object') return;
    const now = Date.now();
    const player = this.players.get(client.sessionId);
    if (player.lastInputAt && now - player.lastInputAt < 45) return;
    player.lastInputAt = now;
    const input = {
      playerId: client.sessionId,
      seq: Number.isInteger(payload.seq) ? payload.seq : 0,
      moveX: clampNumber(payload.moveX, -1, 1), moveZ: clampNumber(payload.moveZ, -1, 1),
      yaw: clampAngle(payload.yaw), pitch: Math.max(-1.45, Math.min(1.45, clampNumber(payload.pitch, -1.45, 1.45))),
      fire: !!payload.fire, jump: !!payload.jump, crouch: !!payload.crouch,
    };
    this.broadcast('input', input, { except: client });
  }

  receiveWorld(client, payload) {
    if (!this.started || client.sessionId !== this.hostId || !payload || typeof payload !== 'object') return;
    if (Date.now() - (this.lastWorldAt ?? 0) < 90) return;
    this.lastWorldAt = Date.now();
    this.broadcast('world', sanitizeWorld(payload));
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    if (this.hostId === id) {
      this.hostId = this.players.keys().next().value ?? null;
      const next = this.players.get(this.hostId);
      if (next) next.isHost = true;
      this.broadcast('host:changed', { playerId: this.hostId });
    }
    this.publishLobby();
  }

  publishLobby() {
    this.broadcast('lobby', {
      code: this.roomCode, hostId: this.hostId, started: this.started,
      players: [...this.players.values()].map(({ lastInputAt, ...publicPlayer }) => publicPlayer),
      bots: this.bots, settings: this.settings, counts: this.teamCounts(),
    });
  }

  onDispose() { activeCodes.delete(this.roomCode); }
}

function clampNumber(value, min, max) { return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 0; }
function clampAngle(value) { return clampNumber(value, -Math.PI * 8, Math.PI * 8); }
function sanitizeWorld(payload) {
  const asPlayer = value => ({
    id: String(value?.id ?? '').slice(0, 40), team: TEAMS.includes(value?.team) ? value.team : 'T',
    x: clampNumber(value?.x, -60, 60), y: clampNumber(value?.y, 0, 12), z: clampNumber(value?.z, -70, 70),
    yaw: clampAngle(value?.yaw), hp: Math.round(clampNumber(value?.hp, 0, 100)), alive: !!value?.alive,
  });
  return {
    at: Date.now(), round: Math.max(1, Math.min(30, Math.floor(clampNumber(payload.round, 1, 30)))),
    state: ['freezetime', 'live', 'bomb_planted', 'round_over', 'match_over'].includes(payload.state) ? payload.state : 'live',
    scoreT: Math.floor(clampNumber(payload.scoreT, 0, 30)), scoreCT: Math.floor(clampNumber(payload.scoreCT, 0, 30)),
    players: Array.isArray(payload.players) ? payload.players.slice(0, MAX_PLAYERS).map(asPlayer) : [],
    bots: Array.isArray(payload.bots) ? payload.bots.slice(0, MAX_PLAYERS).map(asPlayer) : [],
    bomb: payload.bomb && Number.isFinite(payload.bomb.x) && Number.isFinite(payload.bomb.z) ? { planted: !!payload.bomb.planted, x: clampNumber(payload.bomb.x, -60, 60), z: clampNumber(payload.bomb.z, -70, 70), seconds: clampNumber(payload.bomb.seconds, 0, 60) } : null,
  };
}
