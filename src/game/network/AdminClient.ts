export interface AdminProfile {
  name: string;
  credits: number;
  xp: number;
  level: number;
  admin: true;
}

export interface AdminAuditEntry {
  id: string;
  action: 'login' | 'credits' | 'xp' | 'level';
  amount: number | null;
  before: { credits: number; xp: number } | null;
  after: { credits: number; xp: number } | null;
  createdAt: string;
}

export class AdminClient {
  private readonly base: string | null;

  constructor() {
    const raw = (import.meta.env.VITE_ROOM_SERVER_URL ?? '').trim();
    try {
      const url = new URL(raw);
      if (url.protocol === 'ws:') url.protocol = 'http:';
      if (url.protocol === 'wss:') url.protocol = 'https:';
      this.base = ['http:', 'https:'].includes(url.protocol)
        && (!import.meta.env.PROD || url.protocol === 'https:')
        ? url.origin
        : null;
    } catch {
      this.base = null;
    }
  }

  get available(): boolean { return this.base !== null; }

  async login(password: string, playerId: string, profile: { name: string; credits: number; xp: number }) {
    return this.request<{ token: string; profile: AdminProfile }>('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password, playerId, profile }),
    });
  }

  async me(token: string) {
    return this.request<{ profile: AdminProfile }>('/admin/me', { headers: { Authorization: `Bearer ${token}` } });
  }

  async grant(token: string, type: 'credits' | 'xp' | 'level', amount: number) {
    return this.request<{ profile: AdminProfile }>('/admin/grant', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type, amount }),
    });
  }

  async audit(token: string) {
    return this.request<{ entries: AdminAuditEntry[] }>('/admin/audit', {
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    if (!this.base) throw new Error('Admin sunucusu şu an yapılandırılmamış.');
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...init.headers },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new Error('Admin sunucusuna ulaşılamadı.');
    }
    const payload = await response.json().catch(() => ({})) as { error?: string } & T;
    if (!response.ok) throw new Error(payload.error || 'Admin isteği tamamlanamadı.');
    return payload;
  }
}
