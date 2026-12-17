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
import type { BotStyle, Difficulty, Team } from '../game/types';
import { BOT_STYLES } from '../game/ai/Behavior';
import type { AudioEngine } from '../game/core/AudioEngine';
import { WEAPONS } from '../game/weapons/weaponData';
import { OnlineLobby } from './lobby/OnlineLobby';
import { roomServerStatus } from '../game/network/ColyseusRoomClient';
import type { ColyseusRoomClient } from '../game/network/ColyseusRoomClient';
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
  onStart: (room?: ColyseusRoomClient) => void;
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
  const [serverStatus, setServerStatus] = useState<'ready' | 'missing' | 'invalid' | 'unchecked'>('unchecked');
  const onlineReady = serverStatus === 'ready';
  const { team, difficulty, botStyle } = profile.match;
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
      <button
        className="launch"
        onClick={() => {
          setServerStatus(roomServerStatus());
          setMode('choose');
        }}
        disabled={loading}
      >
        <span>
          {loading ? (
            <i className="loader" />
          ) : (
            <Play size={24} strokeWidth={1.6} fill="currentColor" />
          )}
          {loading ? 'Yükleniyor' : 'Maça Başla'}
        </span>
        <Stripes />
      </button>
      {mode !== 'closed' && (
        <Dialog
          fullscreen
          title={mode === 'online' ? 'ONLINE ODA' : mode === 'bot' ? 'BOT MAÇI' : 'OYUN MODU'}
          close={() => setMode('closed')}
          back={mode === 'choose' ? undefined : () => setMode('choose')}
        >
          {mode === 'choose' ? (
            <div className="fullscreen-flow mode-flow">
              <div className="fullscreen-flow-heading">
                <Eyebrow>MAÇI NASIL OYNAMAK İSTERSİN?</Eyebrow>
                <h2>OYUN MODU SEÇ</h2>
                <p>Takımını ve maç ayarlarını bir sonraki adımda belirle.</p>
              </div>
              <div className="mode-choice-grid">
                <button type="button" className="mode-choice" onClick={() => setMode('bot')}>
                  <span className="mode-choice-icon"><Bot /></span>
                  <span><b>Bot</b><small>Takımını ve bot ayarlarını seçip hemen oyna.</small></span>
                  <ChevronDown className="mode-choice-arrow" />
                </button>
                <button type="button" className="mode-choice" disabled={!onlineReady} onClick={() => setMode('online')}>
                  <span className="mode-choice-icon"><Users /></span>
                  <span>
                    <b>Online</b>
                    <small>{onlineReady ? 'Oda oluştur veya oda koduyla katıl.' : serverStatus === 'missing' ? 'Sunucu adresi ayarlanana kadar kullanılamıyor.' : 'Sunucu adresi geçersiz; bağlantı kullanılamıyor.'}</small>
                  </span>
                  {!onlineReady && <span className="mode-choice-status">ŞU AN DEVRE DIŞI</span>}
                  {onlineReady && <ChevronDown className="mode-choice-arrow" />}
                </button>
              </div>
              {!onlineReady && (
                <p className="mode-online-help">
                  {serverStatus === 'missing'
                    ? <>Çevrim içi mod şu an devre dışı. Vercel'de <code>VITE_ROOM_SERVER_URL</code> yapılandırılmalı.</>
                    : <><code>VITE_ROOM_SERVER_URL</code> geçerli bir yayın sunucusuna ayarlanana kadar çevrim içi mod devre dışı.</>}{' '}
                  Bot modu her durumda çalışır.
                </p>
              )}
            </div>
          ) : mode === 'bot' ? (
            <div className="fullscreen-flow bot-flow">
              <div className="fullscreen-flow-heading">
                <Eyebrow>BOT MAÇI</Eyebrow>
                <h2>MAÇ AYARLARI</h2>
                <p>Takımını, bot zorluğunu ve karşılaşmanın oynanış tarzını seç.</p>
              </div>
              <div className="setup-controls bot-settings-controls">
                <Selector
                  title="Takım"
                  icon={<ShieldHalf />}
                  current={team}
                  onChange={id => change({ team: id })}
                  choices={(Object.keys(TEAMS) as Team[]).map(id => ({ id, label: TEAMS[id].name, detail: TEAMS[id].role }))}
                />
                <Selector
                  title="Bot Zorluğu"
                  icon={<Bot />}
                  current={difficulty}
                  onChange={id => change({ difficulty: id })}
                  choices={(Object.keys(DIFFICULTIES) as Difficulty[]).map(id => ({
                    id,
                    label: DIFFICULTIES[id],
                    icon: <span className={`bars ${id}`}><i /><i /><i /></span>,
                  }))}
                />
                <Selector
                  title="Bot Tarzı"
                  icon={<ShieldHalf />}
                  current={botStyle}
                  onChange={id => { audio.menuTick(); store.configure({ botStyle: id }); }}
                  choices={(Object.keys(BOT_STYLES) as BotStyle[]).map(id => ({ id, label: BOT_STYLES[id].label }))}
                />
              </div>
              <button className="launch bot-start" disabled={loading} onClick={() => { setMode('closed'); onStart(); }}>
                <span><Play size={22} fill="currentColor" />{loading ? 'Yükleniyor' : 'Maça Başla'}</span>
                <Stripes />
              </button>
            </div>
          ) : (
            <OnlineLobby profile={profile} close={() => setMode('choose')} />
          )}
        </Dialog>
      )}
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
    <Dialog wide fullscreen title="Oyuncu Profili & Vitrin" close={close}>
      <div className="profile-head">
        <img src={avatar.src} alt={avatar.name} />
        <div className="grow min-w-0">
          {edit ? (
            <form
              onSubmit={event => {
                event.preventDefault();
                store.submitName(name);
                setName(store.snapshot().name);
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
