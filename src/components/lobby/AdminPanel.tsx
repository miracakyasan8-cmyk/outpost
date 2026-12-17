import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { BadgeCheck, Coins, KeyRound, LockKeyhole, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import type { PlayerStore } from '../../game/progression/PlayerStore';
import { AdminClient, type AdminAuditEntry, type AdminProfile } from '../../game/network/AdminClient';
import { Dialog, Eyebrow } from './Common';

function levelFor(xp: number) { return 1 + Math.floor(xp / 500); }

const actionName: Record<AdminAuditEntry['action'], string> = {
  login: 'Oturum açıldı',
  credits: 'Kredi eklendi',
  xp: 'XP eklendi',
  level: 'Seviye ayarlandı',
};

export function AdminPanel({ store, close }: { store: PlayerStore; close: () => void }) {
  const profile = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [client] = useState(() => new AdminClient());
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [serverProfile, setServerProfile] = useState<AdminProfile | null>(null);
  const [audit, setAudit] = useState<AdminAuditEntry[]>([]);
  const [creditsAmount, setCreditsAmount] = useState('1000');
  const [xpAmount, setXpAmount] = useState('500');
  const [levelAmount, setLevelAmount] = useState(String(Math.min(100, levelFor(profile.stats.xp))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const shown = serverProfile ?? {
    name: profile.name,
    credits: profile.credits,
    xp: profile.stats.xp,
    level: levelFor(profile.stats.xp),
    admin: false as const,
  };

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client.available || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await client.login(password, store.playerId, {
        name: profile.name,
        credits: profile.credits,
        xp: profile.stats.xp,
      });
      setToken(result.token);
      setServerProfile(result.profile);
      store.applyAdminProfile(result.profile);
      setPassword('');
      setNotice('Admin oturumu açıldı.');
      const history = await client.audit(result.token);
      setAudit(history.entries);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Giriş reddedildi.');
    } finally { setBusy(false); }
  }

  async function grant(type: 'credits' | 'xp' | 'level', value: string) {
    const amount = Number(value);
    if (!token || !Number.isSafeInteger(amount) || amount < 1 || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await client.grant(token, type, amount);
      setServerProfile(result.profile);
      store.applyAdminProfile(result.profile);
      setNotice(type === 'credits' ? 'Kredi bakiyesi kaydedildi.' : type === 'xp' ? 'XP bakiyesi kaydedildi.' : 'Seviye kaydedildi.');
      const history = await client.audit(token);
      setAudit(history.entries);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Admin işlemi tamamlanamadı.');
    } finally { setBusy(false); }
  }

  return (
    <Dialog fullscreen title="ADMIN PANELİ" close={close}>
      <div className="admin-panel">
        <header className="admin-panel-heading">
          <div>
            <Eyebrow>YETKİLİ HESAP YÖNETİMİ</Eyebrow>
            <h2>ADMIN PANELİ</h2>
            <p>Hesap bakiyesi ve ilerleme değişiklikleri sunucuda kaydedilir.</p>
          </div>
          <div className={`admin-status ${token ? 'verified' : ''}`}>
            {token ? <BadgeCheck /> : <LockKeyhole />}
            {token ? 'SUNUCUDA DOĞRULANDI' : 'DOĞRULAMA BEKLİYOR'}
          </div>
        </header>

        {!token ? (
          <section className="admin-login-card">
            <div className="admin-card-icon"><KeyRound /></div>
            <div className="admin-login-copy">
              <h3>Yönetici doğrulaması</h3>
              <p>Şifre sunucuya güvenli bağlantı üzerinden gönderilir. Bu tarayıcıda saklanmaz.</p>
            </div>
            <form onSubmit={login} className="admin-login-form">
              <label htmlFor="admin-password">Admin şifresi</label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="Şifre"
                required
                disabled={!client.available || busy}
              />
              <button className="admin-primary" type="submit" disabled={!client.available || busy || !password}>
                <LockKeyhole size={17} />{busy ? 'Kontrol ediliyor' : 'Doğrula'}
              </button>
            </form>
            {!client.available && <p className="admin-inline-note"><ShieldAlert size={15} />Admin sunucusu yapılandırılmamış. Çevrim içi sunucu ayarını kontrol et.</p>}
          </section>
        ) : (
          <>
            <section className="admin-stats-grid" aria-label="Admin hesap bilgileri">
              <article><span><UserRound />Oyuncu</span><b>{shown.name}</b></article>
              <article><span><Sparkles />Seviye</span><b>{shown.level} <small>/ 100</small></b></article>
              <article><span><Coins />Kredi</span><b>{shown.credits.toLocaleString('tr-TR')}</b></article>
              <article><span><Sparkles />Toplam XP</span><b>{shown.xp.toLocaleString('tr-TR')}</b></article>
            </section>

            <section className="admin-grants-grid" aria-label="Hesap geliştirme işlemleri">
              <form onSubmit={event => { event.preventDefault(); void grant('credits', creditsAmount); }} className="admin-grant-card">
                <h3><Coins />Kredi ekle</h3>
                <label htmlFor="admin-credits">Miktar <small>En fazla 1.000.000 / işlem</small></label>
                <input id="admin-credits" type="number" min="1" max="1000000" step="1" value={creditsAmount} onChange={event => setCreditsAmount(event.target.value)} />
                <button className="admin-primary" disabled={busy}>Bakiye ekle</button>
              </form>
              <form onSubmit={event => { event.preventDefault(); void grant('xp', xpAmount); }} className="admin-grant-card">
                <h3><Sparkles />XP ekle</h3>
                <label htmlFor="admin-xp">Miktar <small>Seviye sınırında durur</small></label>
                <input id="admin-xp" type="number" min="1" max="10000" step="1" value={xpAmount} onChange={event => setXpAmount(event.target.value)} />
                <button className="admin-primary" disabled={busy}>XP ekle</button>
              </form>
              <form onSubmit={event => { event.preventDefault(); void grant('level', levelAmount); }} className="admin-grant-card">
                <h3><BadgeCheck />Seviye ayarla</h3>
                <label htmlFor="admin-level">Hedef seviye <small>1–100</small></label>
                <input id="admin-level" type="number" min="1" max="100" step="1" value={levelAmount} onChange={event => setLevelAmount(event.target.value)} />
                <button className="admin-primary" disabled={busy}>Seviyeyi uygula</button>
              </form>
            </section>

            <section className="admin-audit-card">
              <div className="admin-audit-heading"><div><Eyebrow>SON 20 KAYIT</Eyebrow><h3>İşlem geçmişi</h3></div><span>PostgreSQL</span></div>
              {audit.length ? <ol>{audit.map(entry => <li key={entry.id}>
                <span className="admin-audit-dot" />
                <span><b>{actionName[entry.action]}</b><small>{new Date(entry.createdAt).toLocaleString('tr-TR')}</small></span>
                <strong>{entry.amount === null ? '—' : entry.action === 'credits' ? `+${entry.amount.toLocaleString('tr-TR')} kredi` : entry.action === 'xp' ? `+${entry.amount.toLocaleString('tr-TR')} XP` : entry.action === 'level' ? `Seviye ${entry.amount}` : '—'}</strong>
              </li>)}</ol> : <p className="admin-empty-history">Henüz kaydedilmiş işlem yok.</p>}
            </section>
          </>
        )}

        {error && <p className="admin-feedback error" role="alert">{error}</p>}
        {notice && <p className="admin-feedback success" role="status">{notice}</p>}
        <p className="admin-footnote">Admin yetkisi bu oturum için sunucu tarafından imzalanır; oturum 20 dakika sonra sona erer.</p>
      </div>
    </Dialog>
  );
}
