/** Transport-neutral room API. Supply an authenticated pub/sub adapter (for example Ably)
 * from the host app; provider secrets must stay on the server and never in VITE_ variables. */
export type RoomEvent =
  | { type: 'presence'; playerId: string; name: string; joined: boolean }
  | { type: 'state'; playerId: string; x: number; y: number; z: number; yaw: number; pitch: number }
  | { type: 'shot'; playerId: string; weapon: string; origin: number[]; direction: number[] }
  | { type: 'damage'; playerId: string; targetId: string; amount: number; zone: string }
  | { type: 'round'; state: string; scoreT: number; scoreCT: number }
  | { type: 'bomb'; action: 'plant' | 'defuse' | 'drop' | 'pickup'; x: number; z: number };

export interface RoomTransport {
  connect(room: string, receive: (event: RoomEvent) => void): Promise<void>;
  publish(event: RoomEvent): Promise<void>;
  disconnect(): Promise<void>;
}

export class RoomManager {
  public status: 'unconfigured' | 'connecting' | 'connected' | 'error' = 'unconfigured';
  private lastState = 0;
  private lastPayload = '';
  constructor(private readonly transport?: RoomTransport) {}

  public async join(code: string, receive: (event: RoomEvent) => void) {
    const room = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (room.length !== 6 || !this.transport) { this.status = this.transport ? 'error' : 'unconfigured'; return false; }
    this.status = 'connecting';
    try { await this.transport.connect(room, receive); this.status = 'connected'; return true; }
    catch { this.status = 'error'; return false; }
  }

  public async send(event: RoomEvent) {
    if (this.status !== 'connected' || !this.transport) return false;
    if (event.type === 'state') {
      const now = performance.now();
      const payload = `${event.x.toFixed(2)}:${event.y.toFixed(2)}:${event.z.toFixed(2)}:${event.yaw.toFixed(3)}:${event.pitch.toFixed(3)}`;
      if (now - this.lastState < 60 || payload === this.lastPayload) return false;
      this.lastState = now; this.lastPayload = payload;
    }
    try { await this.transport.publish(event); return true; } catch { this.status = 'error'; return false; }
  }

  public async leave() { try { await this.transport?.disconnect(); } finally { this.status = this.transport ? 'unconfigured' : 'unconfigured'; } }
}

export function createRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}
