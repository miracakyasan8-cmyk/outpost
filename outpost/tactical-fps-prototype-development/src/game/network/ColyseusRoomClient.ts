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
type RoomEnvironment = { VITE_ROOM_SERVER_URL?: string };

function configuredRoomUrl(): string {
  return ((import.meta as ImportMeta & { env?: RoomEnvironment }).env?.VITE_ROOM_SERVER_URL ?? '').trim();
}

export function roomServerStatus(): 'ready' | 'missing' | 'invalid' {
  const url = configuredRoomUrl();
  if (!url) return 'missing';
  try {
    const protocol = new URL(url).protocol;
    return ['ws:', 'wss:', 'http:', 'https:'].includes(protocol) ? 'ready' : 'invalid';
  } catch {
    return 'invalid';
  }
}

export function isRoomServerConfigured(): boolean {
  return roomServerStatus() === 'ready';
}

export function makeRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, value => alphabet[value % alphabet.length]).join('');
}

export class ColyseusRoomClient {
  private client: Client;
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
    if (!endpoint) throw new Error('Çevrim içi sunucu adresi ayarlanmamış. VITE_ROOM_SERVER_URL tanımlanmalı.');
    try {
      const protocol = new URL(endpoint).protocol;
      if (!['ws:', 'wss:', 'http:', 'https:'].includes(protocol)) throw new Error('protocol');
    } catch {
      throw new Error('VITE_ROOM_SERVER_URL geçerli bir http(s) veya ws(s) adresi olmalı.');
    }
    this.client = new Client(endpoint);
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
    this.code = makeRoomCode();
    const room = await this.client.create('outpost', { code: this.code, profile });
    this.bind(room);
    return room;
  }

  async join(code: string, profile: { name: string; avatar: string; level: number; team: 'T' | 'CT' }) {
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) throw new Error('Oda kodu 6 karakter olmalı.');
    this.code = normalized;
    const room = await this.client.join('outpost', { code: normalized, profile });
    this.bind(room);
    return room;
  }

  async reconnect() {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) return false;
    try { this.bind(await this.client.reconnect(token)); return true; }
    catch { sessionStorage.removeItem(tokenKey); return false; }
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
