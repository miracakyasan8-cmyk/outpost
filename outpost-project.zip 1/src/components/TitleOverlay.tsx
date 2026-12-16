import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Bomb,
  Bot,
  Check,
  ChevronDown,
  ChevronsUp,
  Expand,
  MapPin,
  Minimize,
  Pencil,
  Play,
  ShieldHalf,
  Star,
  Users,
} from 'lucide-react';
import { Showroom } from '../game/render/Showroom';
import { DIFFICULTIES, TEAMS, finishName, finishRarityMeta } from '../game/progression/catalog';
import { AVATARS, getAvatar } from '../game/progression/avatars';
import type { PlayerStore, Profile } from '../game/progression/PlayerStore';
import type { Difficulty, Team } from '../game/types';
import type { AudioEngine } from '../game/core/AudioEngine';
import { WEAPONS } from '../game/weapons/weaponData';
import { createRoomCode } from '../game/network/RoomManager';
import { Coin, Dialog, Eyebrow, ItemImage, Selector, Stripes, tint } from './lobby/Common';
import { SettingsPanel } from './lobby/SettingsPanel';
import { Inventory } from './lobby/Inventory';
import { Shop } from './lobby/Shop';
import '../styles/lobby.css';
import '../styles/vault.css';

const TABS = {
  play: 'Oyna',
  inventory: 'Envanter',
  shop: 'Mağaza',
  settings: 'Ayarlar',
};
export type LobbyTab = keyof typeof TABS;

export interface LobbyProps {
  profile: Profile;
  store: PlayerStore;
  audio: AudioEngine;
  tab: LobbyTab;
  navigate: (page: LobbyTab) => void;
  onStart: () => void;
  loading: boolean;
}

const motes = Array.from({ length: 42 }, (_, i) => ({
  left: `${(i * 48.53) % 100}%`,
  bottom: `${((i * 17.29) % 61) - 15}%`,
  animationDelay: `${-(i * 1.36) % 11}s`,
  animationDuration: `${6 + (i % 8)}s`,
  '--size': `${1 + (i % 3.5)}px`,
  '--wind': `${(i % 6) * 38 - 96}px`,
} as CSSProperties));

function Stage({ profile }: { profile: Profile }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useRef<Showroom | null>(null);
  const {
    showcase,
    match: { team },
  } = profile;

  useEffect(() => {
    const element = canvas.current!;
    if (!element.getContext('webgl2', { alpha: true, powerPreference: 'low-power' })) return;
    room.current = new Showroom(element);
    return () => {
      room.current?.dispose();
      room.current = null;
    };
  }, []);

  useEffect(() => {
    void room.current
      ?.show(team, showcase)
      .catch(() => canvas.current?.removeAttribute('data-ready'));
  }, [team, showcase]);

  return (
    <div className="stage" aria-hidden="true">
      <div className="actor">
        <canvas ref={canvas} />
        <img src={`./art/${team.toLowerCase()}.webp`} alt="" />
      </div>
      <div className="embers">
        {motes.map((style, i) => (
          <i key={i} style={style} />
        ))}
      </div>
    </div>
  );
}

function MatchSetup({ profile, store, onStart, loading, audio }: LobbyProps) {
  const [mode, setMode] = useState<'closed' | 'choose' | 'bot' | 'online'>('closed');
  const [roomCode, setRoomCode] = useState('');
  const [activeCode, setActiveCode] = useState('');
  const { team, difficulty } = profile.match;
  function change(patch: Partial<Pick<Profile['match'], 'team' | 'difficulty'>>) {
    audio.menuTick();
    store.configure(patch);
  }
  return (
    <section className="setup" aria-label="Maç ayarları">
      <div className="setup-heading">
        <Eyebrow>5v5 Competitive</Eyebrow>
        <h1 className="mode-name">REKABETÇİ</h1>
        <div className="match-info">
          <span>
            <Users />
            5v5
          </span>
          <i />
          <span>
            <Bomb />
            Bomba İmha
          </span>
          <i />
          <span>
            <MapPin />
            de_outpost
          </span>
        </div>
      </div>
      <div className="setup-controls">
        <Selector
          title="Takım"
          icon={<ShieldHalf />}
          current={team}
          onChange={id => change({ team: id })}
          choices={(Object.keys(TEAMS) as Team[]).map(id => ({
            id,
            label: TEAMS[id].name,
            detail: TEAMS[id].role,
          }))}
        />
        <Selector
          title="Bot Zorluğu"
          icon={<Bot />}
          current={difficulty}
          onChange={id => change({ difficulty: id })}
          choices={(Object.keys(DIFFICULTIES) as Difficulty[]).map(id => ({
            id,
            label: DIFFICULTIES[id],
            icon: (
              <span className={`bars ${id}`}>
                <i />
                <i />
                <i />
              </span>
            ),
          }))}
        />
      </div>
      <button className="launch" onClick={() => setMode('choose')} disabled={loading}>
        <span>
          {loading ? (
            <i className="loader" />
          ) : (
            <Play size={24} strokeWidth={1.6} fill="currentColor" />
          )}
          {loading ? 'Yükleniyor' : 'Oyna'}
        </span>
        <Stripes />
      </button>
      {mode !== 'closed' && <Dialog title={mode === 'online' ? 'Online Oda' : mode === 'bot' ? 'Bot Maçı' : 'Oyun Modu'} close={() => { setMode('closed'); setActiveCode(''); }}>
        {mode === 'choose' ? <div className="setup-controls">
          <button className="launch" onClick={() => setMode('bot')}><Bot /> Bot</button>
          <button className="launch" onClick={() => setMode('online')}><Users /> Online</button>
        </div> : mode === 'bot' ? <>
          <p>Bot zorluğunu seç, ardından maça başla.</p>
          <div className="setup-controls">
            <Selector title="Bot Zorluğu" icon={<Bot />} current={profile.match.difficulty} onChange={id => store.configure({ difficulty: id })} choices={(Object.keys(DIFFICULTIES) as Difficulty[]).map(id => ({ id, label: DIFFICULTIES[id] }))} />
          </div>
          <button className="launch" disabled={loading} onClick={() => { setMode('choose'); onStart(); }}>Bot Maçını Başlat</button>
        </> : <>
          <p>Oda oluştur veya mevcut oda kodunu gir.</p>
          {activeCode ? <div className="showcase-featured"><strong>Oda kodu: {activeCode}</strong><button onClick={() => void navigator.clipboard?.writeText(activeCode)}>Kopyala</button></div> : <div className="setup-controls">
          <button className="launch" onClick={() => { const code = createRoomCode(); setActiveCode(code); setRoomCode(code); }}>Oda Oluştur</button>
            <label>Oda Kodu<input aria-label="Oda Kodu" maxLength={6} value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <button disabled={roomCode.length !== 6} onClick={() => setActiveCode(roomCode)}>Koda Katıl</button>
          </div>}
          {activeCode && <p>Oda bağlantı katmanı hazır olduğunda bu kodla eşleşen oyuncular bağlanacak. Şu an ağ sağlayıcısı yapılandırılmadı.</p>}
        </>}
      </Dialog>}
    </section>
  );
}

const level = (profile: Profile) => 1 + Math.floor(profile.stats.xp / 500);

function ProfileView({
  profile,
  store,
  audio,
  close,
}: Pick<LobbyProps, 'profile' | 'store' | 'audio'> & { close: () => void }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(profile.name);
  const avatar = getAvatar(profile.avatar);
  const unlocked = store.unlockedList();
  const showcaseMeta = finishRarityMeta(profile.showcase.variant);

  return (
    <Dialog wide title="Oyuncu Profili & Vitrin" close={close}>
      <div className="profile-head">
        <img src={avatar.src} alt={avatar.name} />
        <div className="grow min-w-0">
          {edit ? (
            <form
              onSubmit={event => {
                event.preventDefault();
                store.rename(name);
                setEdit(false);
              }}
            >
              <input
                aria-label="Oyuncu adı"
                maxLength={16}
                value={name}
                autoFocus
                onChange={event => setName(event.target.value)}
              />
              <button aria-label="Kaydet" disabled={!name.trim()}>
                <Check />
              </button>
            </form>
          ) : (
            <button className="edit-name" onClick={() => setEdit(true)}>
              {profile.name}
              <Pencil size={16} />
            </button>
          )}
          <div className="xp-label">
            <span>
              Seviye {level(profile)} · {avatar.title}
            </span>
            <span>{profile.stats.xp % 500} / 500 XP</span>
          </div>
          <div className="progress-track">
            <i style={{ width: `${(profile.stats.xp % 500) / 5}%` }} />
          </div>
        </div>
      </div>

      <div className="summary-results">
        <span>
          <strong>{profile.stats.played}</strong>Maç
        </span>
        <span>
          <strong>{profile.stats.won}</strong>Galibiyet
        </span>
        <span>
          <strong>{profile.stats.kills}</strong>Skor
        </span>
        <span>
          <strong>{profile.stats.headshots}</strong>Kafa Vuruşu
        </span>
        <span>
          <strong>
            <Coin amount={profile.credits} />
          </strong>
          Kredi
        </span>
      </div>

      <div className="profile-custom-grid">
        {/* Avatar / Emblem Picker */}
        <section className="profile-section">
          <div className="profile-section-title">Profil Logosu (Amblem)</div>
          <div className="avatar-picker-grid">
            {AVATARS.map(av => {
              const selected = profile.avatar === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  className={`avatar-choice ${selected ? 'selected' : ''}`}
                  onClick={() => {
                    store.setAvatar(av.id);
                    audio.menuTick();
                  }}
                  aria-label={`Logo seç: ${av.name}`}
                  aria-pressed={selected}
                >
                  <img src={av.src} alt={av.name} />
                  <span>{av.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Showcase Skin Picker */}
        <section className="profile-section">
          <div className="profile-section-title">
            <Star size={14} fill="currentColor" /> Vitrin Skini
          </div>
          <div className="showcase-featured" style={tint(showcaseMeta.color)}>
            <ItemImage finish={profile.showcase} />
            <div>
              <span className="rarity-pill" style={{ color: showcaseMeta.color }}>
                {showcaseMeta.name}
              </span>
              <strong>
                {WEAPONS[profile.showcase.weapon].name} ·{' '}
                {finishName(profile.showcase.weapon, profile.showcase.variant)}
              </strong>
              <small>Profilinde ve lobi 3B sahnesinde sergilenir.</small>
            </div>
          </div>
          <div className="showcase-list tactical-scroll">
            {unlocked.map(item => {
              const active =
                profile.showcase.weapon === item.weapon &&
                profile.showcase.variant === item.variant;
              const meta = finishRarityMeta(item.variant);
              return (
                <button
                  key={`${item.weapon}:${item.variant}`}
                  type="button"
                  className={`showcase-option ${active ? 'selected' : ''}`}
                  style={tint(meta.color)}
                  onClick={() => {
                    store.setShowcase(item);
                    audio.menuTick();
                  }}
                >
                  <ItemImage finish={item} />
                  <span>
                    <b>{WEAPONS[item.weapon].name}</b>
                    <small style={{ color: meta.color }}>
                      {finishName(item.weapon, item.variant)}
                    </small>
                  </span>
                  {active && <Check size={15} className="ml-auto text-accent" />}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <p className="fine-print">
        {store.persistent
          ? 'İsim, logo, vitrin skini ve açık skinler tarayıcı hafızasında saklanır.'
          : 'Depolama kapalı; değişiklikler yalnızca bu oturumda saklanır.'}
      </p>
    </Dialog>
  );
}

export function TitleOverlay(props: LobbyProps) {
  const { profile, store, audio, tab, navigate, loading } = props;
  const [profileOpen, setProfileOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const avatar = getAvatar(profile.avatar);

  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    sync();
    document.addEventListener('fullscreenchange', sync);
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]') && tab !== 'play' && !loading) {
        navigate('play');
      }
    };
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      window.removeEventListener('keydown', esc);
    };
  }, [navigate, tab, loading]);

  async function fullscreen() {
    if (expanded) return setExpanded(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setExpanded(true);
    }
  }

  return (
    <main
      className={`lobby ${tab === 'play' ? 'in-play' : 'in-vault'} ${expanded ? 'minimal' : ''}`}
      onPointerDownCapture={() => audio.unlock()}
    >
      <div className="landscape" />
      <Stage profile={profile} />
      <header className="lobby-bar" inert={loading}>
        <button className="wordmark" onClick={() => navigate('play')} aria-label="Outpost ana menü">
          <img src="./mark.svg" alt="" />
          <b>OUTPOST</b>
        </button>
        <nav aria-label="Ana menü">
          {(Object.keys(TABS) as LobbyTab[]).map(id => (
            <button
              key={id}
              aria-current={id === tab ? 'page' : undefined}
              onClick={() => {
                if (id !== tab) audio.menuTick();
                navigate(id);
              }}
            >
              {TABS[id]}
            </button>
          ))}
        </nav>
        <div className="account">
          <button
            className="balance"
            aria-label={`${profile.credits} kredi, mağazayı aç`}
            onClick={() => {
              audio.menuTick();
              navigate('shop');
            }}
          >
            <Coin amount={profile.credits} />
          </button>
          <button
            className="user-profile"
            aria-label="Oyuncu profili"
            onClick={() => {
              audio.menuTick();
              setProfileOpen(true);
            }}
          >
            <div className="avatar">
              <img src={avatar.src} alt={avatar.name} />
              <i />
            </div>
            <span className="account-name">
              <b>{profile.name}</b>
              <span>
                <ChevronsUp size={15} strokeWidth={3} />
                Seviye {level(profile)}
              </span>
            </span>
            <ChevronDown className="profile-more" size={16} />
          </button>
        </div>
      </header>

      {tab === 'play' ? (
        <div className="play-layout">
          <MatchSetup {...props} />
        </div>
      ) : (
        <div className="vault-scroll tactical-scroll" key={tab}>
          {tab === 'settings' ? (
            <SettingsPanel
              store={store}
              settings={profile.settings}
              update={patch => store.settings(patch)}
            />
          ) : tab === 'shop' ? (
            <Shop
              profile={profile}
              store={store}
              audio={audio}
              navigateInventory={() => navigate('inventory')}
            />
          ) : (
            <Inventory profile={profile} store={store} audio={audio} />
          )}
        </div>
      )}

      <footer className="lobby-footer" inert={loading}>
        <button onClick={fullscreen}>
          {full || expanded ? <Minimize /> : <Expand />}
          {full || expanded ? 'Küçült' : 'Tam ekran'}
        </button>
      </footer>

      {profileOpen && (
        <ProfileView
          profile={profile}
          store={store}
          audio={audio}
          close={() => setProfileOpen(false)}
        />
      )}
    </main>
  );
}
