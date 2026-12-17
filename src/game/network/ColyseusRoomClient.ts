import { Client, type Room } from '@colyseus/sdk';

export interface RoomPlayer {
  id: string; name: string; avatar: string; level: number; team: 'T' | 'CT';
  ready: boolean; connected: boolean; isHost: boolean;
}
export interface RoomBot { id: string; name: string; team: 'T' | 'CT'; difficulty: string; style: string }
export interface LobbySnapshot {
  code: string; hostId: string | null; started: boolean; players: RoomPlayer[]; bots: RoomBot[];
  settings: { difficulty: string; style: string }; counts: { T: number; CT: number };
}

const tokenKey = 'outpost.room.reconnect.v1';
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function configuredRoomUrl(): string {
  return (import.meta.env.VITE_ROOM_SERVER_URL ?? '').trim();
}

export function roomServerStatus(): 'ready' | 'missing' | 'invalid' {
  const url = configuredRoomUrl();
  if (!url) return 'missing';
  try {
    const parsed = new URL(url);
    if (!['ws:', 'wss:', 'http:', 'https:'].includes(parsed.protocol)) return 'invalid';
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const loopback = host === 'localhost' || host.endsWith('.localhost') || host === '::1'
      || host === '0.0.0.0' || /^127(?:\.\d{1,3}){3}$/.test(host);
    if (import.meta.env.PROD && loopback) return 'invalid';
    return 'ready';
  } catch {
    return 'invalid';
  }
}

export function makeRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, value => alphabet[value % alphabet.length]).join('');
}

export class ColyseusRoomClient {
  private client: Client | null = null;
  private room: Room | null = null;
  private lastInputAt = 0;
  private lastInputKey = '';
  private inputSeq = 0;
  public playerId = '';
  public code = '';
  public latestLobby: LobbySnapshot | null = null;
  public error = '';
  public onLobby?: (snapshot: LobbySnapshot) => void;
  public onMatchStart?: (payload: { seed: string; settings: LobbySnapshot['settings']; bots: RoomBot[]; startedAt: number }) => void;
  public onError?: (message: string) => void;
  public onConnection?: (connected: boolean) => void;
  public onInput?: (input: { playerId: string; seq: number; moveX: number; moveZ: number; yaw: number; pitch: number; fire: boolean; jump: boolean; crouch: boolean }) => void;
  public onWorld?: (snapshot: unknown) => void;

  constructor(url = configuredRoomUrl()) {
    const endpoint = url.trim();
    try {
      const parsed = new URL(endpoint);
      if (!endpoint || !['ws:', 'wss:', 'http:', 'https:'].includes(parsed.protocol)) return;
      const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
      const loopback = host === 'localhost' || host.endsWith('.localhost') || host === '::1'
        || host === '0.0.0.0' || /^127(?:\.\d{1,3}){3}$/.test(host);
      if (import.meta.env.PROD && loopback) return;
      this.client = new Client(endpoint);
    } catch {
      this.client = null;
    }
  }

  get canConnect() { return this.client !== null; }
  get canReconnect() {
    try { return !!sessionStorage.getItem(tokenKey); }
    catch { return false; }
  }

  private bind(room: Room) {
    this.room = room;
    this.playerId = room.sessionId;
    room.onMessage('lobby', data => { this.latestLobby = data as LobbySnapshot; this.onLobby?.(this.latestLobby); });
    room.onMessage('match:start', data => this.onMatchStart?.(data));
    room.onMessage('input', data => this.onInput?.(data));
    room.onMessage('world', data => this.onWorld?.(data));
    room.onMessage('error', data => { this.error = String(data?.message ?? 'Oda işlemi başarısız.'); this.onError?.(this.error); });
    room.onDrop?.(() => this.onConnection?.(false));
    room.onReconnect?.(() => { this.onConnection?.(true); sessionStorage.setItem(tokenKey, room.reconnectionToken); });
    room.onLeave(_code => this.onConnection?.(false));
    sessionStorage.setItem(tokenKey, room.reconnectionToken);
    this.onConnection?.(true);
  }

  async create(profile: { name: string; avatar: string; level: number; team: 'T' | 'CT' }) {
    const client = this.client;
    if (!client) return null;
    this.code = makeRoomCode();
    const room = await client.create('outpost', { code: this.code, profile });
    this.bind(room);
    return room;
  }

  async join(code: string, profile: { name: string; avatar: string; level: number; team: 'T' | 'CT' }) {
    const client = this.client;
    if (!client) return null;
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) return null;
    this.code = normalized;
    const room = await client.join('outpost', { code: normalized, profile });
    this.bind(room);
    return room;
  }

  async reconnect(): Promise<'reconnected' | 'none' | 'unavailable'> {
    const client = this.client;
    if (!client) return 'unavailable';
    let token = '';
    try { token = sessionStorage.getItem(tokenKey) ?? ''; }
    catch { return 'unavailable'; }
    if (!token) return 'none';
    try { this.bind(await client.reconnect(token)); return 'reconnected'; }
    catch {
      try { sessionStorage.removeItem(tokenKey); } catch { /* Storage may be unavailable in private contexts. */ }
      return 'unavailable';
    }
  }

  ready(value: boolean) { this.room?.send('ready', { ready: value }); }
  moveTeam(team: 'T' | 'CT') { this.room?.send('team', { team }); }
  hostMove(playerId: string, team: 'T' | 'CT') { this.room?.send('host:move', { playerId, team }); }
  hostKick(playerId: string) { this.room?.send('host:kick', { playerId }); }
  hostBots(team: 'T' | 'CT', count: number, difficulty: string, style: string) { this.room?.send('host:bots', { team, count, difficulty, style }); }
  startMatch() { this.room?.send('host:start', {}); }

  sendInput(input: { moveX: number; moveZ: number; yaw: number; pitch: number; fire: boolean; jump: boolean; crouch: boolean }) {
    if (!this.room) return;
    const key = `${input.moveX.toFixed(2)}:${input.moveZ.toFixed(2)}:${input.yaw.toFixed(2)}:${input.pitch.toFixed(2)}:${+input.fire}:${+input.jump}:${+input.crouch}`;
    const now = performance.now();
    if (key === this.lastInputKey || now - this.lastInputAt < 50) return;
    this.lastInputAt = now; this.lastInputKey = key;
    this.room.send('input', { ...input, seq: ++this.inputSeq });
  }

  sendWorld(snapshot: unknown) { this.room?.send('world', snapshot); }

  async leave() {
    const room = this.room;
    this.room = null;
    this.latestLobby = null;
    sessionStorage.removeItem(tokenKey);
    await room?.leave();
  }
}
