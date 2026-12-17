import { useEffect, useMemo, useState } from 'react';
import { Crown, DoorOpen, Radio, Shield, ShieldCheck, Swords, UserRound, Users } from 'lucide-react';
import { getAvatar } from '../../game/progression/avatars';
import { BOT_STYLES } from '../../game/ai/Behavior';
import { DIFFICULTIES } from '../../game/progression/catalog';
import type { BotStyle, Difficulty, Team } from '../../game/types';
import type { Profile } from '../../game/progression/PlayerStore';
import { ColyseusRoomClient, makeRoomCode, roomServerStatus, type LobbySnapshot, type RoomPlayer } from '../../game/network/ColyseusRoomClient';

export function OnlineLobby({ profile, close }: { profile: Profile; close: () => void }) {
  const serverStatus = roomServerStatus();
  const client = useMemo(() => {
    if (serverStatus !== 'ready') return null;
    return new ColyseusRoomClient();
  }, [serverStatus]);
  const [code, setCode] = useState('');
  const [input, setInput] = useState('');
  const [snapshot, setSnapshot] = useState<LobbySnapshot | null>(null);
  const [notice, setNotice] = useState(() => client?.canConnect
    ? ''
    : 'Çevrim içi mod şu an devre dışı. Bot modu kullanılabilir.');
  const [serverReady, setServerReady] = useState(() => !!client?.canConnect);
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [style, setStyle] = useState<BotStyle>('tactical');
  const [botTeam, setBotTeam] = useState<Team>('T');
  const [botCount, setBotCount] = useState(1);
  const identity = { name: profile.name, avatar: profile.avatar, level: 1 + Math.floor(profile.stats.xp / 500), team: profile.match.team };

  useEffect(() => {
    if (!client) return;
    client.onLobby = setSnapshot;
    client.onError = message => setNotice(message);
    client.onConnection = setConnected;
    client.onMatchStart = () => setNotice('Oda maçı başlatıldı. Çevrim içi maç senkronizasyonu bu sürümde kullanılamıyor.');
    return () => {
      client.onLobby = undefined; client.onMatchStart = undefined; client.onError = undefined; client.onConnection = undefined;
      void client.leave();
    };
  }, [client]);

  async function connect(kind: 'create' | 'join') {
    if (!client?.canConnect || !serverReady || connecting) return;
    if (kind === 'join' && !/^[A-HJ-NP-Z2-9]{6}$/.test(input)) {
      setNotice('Oda kodunu kontrol et. Kod 6 geçerli harf veya rakamdan oluşmalı.');
      return;
    }
    setNotice('');
    setConnecting(true);
    try {
      const room = kind === 'create'
        ? await client.create(identity)
        : await client.join(input, identity);
      if (!room) {
        setServerReady(false);
        setNotice('Çevrim içi mod şu an devre dışı. Bot modu kullanılabilir.');
        return;
      }
      setCode(client.code || input);
      setConnected(true);
      setServerReady(true);
    } catch {
      setServerReady(false);
      setNotice('Oda bağlantısı kurulamadı. Sunucu yanıt vermiyor veya oda kodu bulunamadı. Bot modu kullanılabilir.');
    } finally {
      setConnecting(false);
    }
  }

  async function reconnect() {
    if (!client?.canConnect || !serverReady || connecting) return;
    setNotice('');
    setConnecting(true);
    try {
      const status = await client.reconnect();
      if (status === 'reconnected') {
        setCode(client.code);
        setConnected(true);
      } else {
        setNotice('Önceki oda yeniden açılamadı. Yeni oda oluşturabilir veya geçerli bir kodla katılabilirsin.');
      }
    } finally {
      setConnecting(false);
    }
  }

  const self = snapshot?.players.find(player => player.id === client?.playerId);
  const isHost = !!self?.isHost;
  const playerColumn = (team: Team, label: string) => {
    const players = snapshot?.players.filter(player => player.team === team) ?? [];
    const bots = snapshot?.bots.filter(bot => bot.team === team) ?? [];
    return <section className="room-team" key={team}>
      <header><span>{team === 'T' ? <Swords /> : <Shield />}{label}</span><b>{players.length + bots.length}<small>/5</small></b></header>
      <div className="room-roster">
        {players.map(player => <PlayerCard key={player.id} player={player} self={player.id === self?.id} host={isHost} onTeam={target => client?.hostMove(player.id, target)} onKick={() => client?.hostKick(player.id)} />)}
        {bots.map(bot => <article className="room-card room-bot" key={bot.id}><span className="room-avatar"><Radio /></span><span className="room-card-copy"><b>{bot.name}</b><small>{DIFFICULTIES[bot.difficulty as Difficulty]} · {BOT_STYLES[bot.style as BotStyle]?.label}</small></span><i>BOT</i></article>)}
        {Array.from({ length: Math.max(0, 5 - players.length - bots.length) }, (_, i) => <div className="room-slot" key={`slot-${team}-${i}`}><UserRound /><span>Boş oyuncu alanı</span></div>)}
      </div>
      {isHost && <button className="room-add-bot" onClick={() => { setBotTeam(team); setBotCount(Math.max(1, 5 - players.length - bots.length)); }}>+ Bot yönetimi</button>}
      {botTeam === team && isHost && <div className="room-bot-controls">
        <label>Bot sayısı <input type="number" min="0" max={Math.max(0, 5 - players.length)} value={botCount} onChange={e => setBotCount(Number(e.target.value))} /></label>
        <select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)} aria-label="Bot zorluğu">{Object.entries(DIFFICULTIES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <select value={style} onChange={e => setStyle(e.target.value as BotStyle)} aria-label="Bot tarzı">{Object.entries(BOT_STYLES).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select>
        <button onClick={() => client?.hostBots(team, Math.max(0, Math.min(5, botCount)), difficulty, style)}>Uygula</button>
      </div>}
    </section>;
  };

  return <div className="online-lobby">
    {!snapshot ? <>
      <div className="online-intro"><span className="online-mark"><Radio /></span><div><b>Gerçek zamanlı oda</b><small>Bağlantı yalnızca oda oluşturduğunda veya katıldığında başlatılır.</small></div><i className={connected ? 'is-online' : ''}>{connected ? 'Bağlı' : serverReady ? 'Bekliyor' : 'Devre dışı'}</i></div>
      {notice && <p className="room-info" role="status">{notice}{client?.canConnect && !serverReady && <button type="button" onClick={() => { setServerReady(true); setNotice(''); }}>Tekrar dene</button>}</p>}
      <div className="online-actions">
        {client?.canReconnect && <button className="room-secondary" disabled={!serverReady || connecting} onClick={() => void reconnect()}>{connecting ? 'Bağlanıyor…' : 'Önceki odaya yeniden bağlan'}</button>}
        <button className="room-primary" disabled={!client?.canConnect || !serverReady || connecting} onClick={() => { setInput(makeRoomCode()); void connect('create'); }}><Users /> {connecting ? 'Bağlanıyor…' : 'Oda oluştur'}</button>
        <div className="room-join"><label htmlFor="room-code">Oda kodu</label><input id="room-code" maxLength={6} autoCapitalize="characters" placeholder="ABC123" value={input} onChange={event => setInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} /><button disabled={!client?.canConnect || !serverReady || connecting || input.length !== 6} onClick={() => void connect('join')}>Katıl</button></div>
      </div>
    </> : <>
      <div className="room-topline"><div><small>ODA KODU</small><strong>{snapshot.code || code}</strong></div><button onClick={() => void navigator.clipboard?.writeText(snapshot.code || code)}>Kodu kopyala</button><span className={connected ? 'is-online' : ''}>{connected ? '● Bağlı' : '○ Yeniden bağlanıyor'}</span></div>
      <div className="room-stats"><span><Users /> {snapshot.players.length}/10 oyuncu</span><span><Crown /> {snapshot.players.find(player => player.isHost)?.name ?? 'Host bekleniyor'}</span></div>
      {notice && <p className="room-info" role="status">{notice}</p>}
      <div className="room-teams">{playerColumn('T', 'TAARRUZ T')}{playerColumn('CT', 'SAVUNMA CT')}</div>
      <div className="room-footer">
        <button className="room-secondary" onClick={() => client?.moveTeam(self?.team === 'T' ? 'CT' : 'T')} disabled={!self || snapshot.started}>Takım değiştir</button>
        {!isHost && <button className="room-secondary" onClick={() => client?.ready(!self?.ready)} disabled={!self || snapshot.started}>{self?.ready ? <><ShieldCheck /> Hazır</> : 'Hazır ol'}</button>}
        {isHost ? <button className="room-primary" disabled title="Oyun içi çevrim içi senkronizasyon henüz tamamlanmadı"><Swords /> Çevrim içi oyun hazırlanıyor</button> : <span>Host maçı başlatana kadar bekle</span>}
        <button className="room-leave" aria-label="Odadan ayrıl" onClick={() => { void client?.leave(); close(); }}><DoorOpen /></button>
      </div>
      {isHost && <small className="room-host-hint">Lobi, takım, hazır durumu ve bot yönetimi hazır. Maç başlatma; oyuncu hareketi, hasar ve raundlar sunucuya bağlanana kadar kapalı.</small>}
    </>}
  </div>;
}

function PlayerCard({ player, self, host, onTeam, onKick }: { player: RoomPlayer; self: boolean; host: boolean; onTeam: (team: Team) => void; onKick: () => void }) {
  const avatar = getAvatar(player.avatar as Parameters<typeof getAvatar>[0]);
  return <article className={`room-card ${self ? 'is-self' : ''} ${!player.connected ? 'is-disconnected' : ''}`}>
    <span className="room-avatar"><img src={avatar.src} alt="" /></span>
    <span className="room-card-copy"><b>{player.name}{self && <small> SEN</small>}</b><small>Seviye {player.level} · {player.connected ? 'Çevrim içi' : 'Bağlantı bekleniyor'}</small></span>
    {player.isHost ? <i className="host-badge"><Crown /> HOST</i> : <i className={player.ready ? 'ready-badge' : 'not-ready-badge'}>{player.ready ? 'HAZIR' : 'BEKLİYOR'}</i>}
    {host && !self && <div className="room-player-actions"><button onClick={() => onTeam(player.team === 'T' ? 'CT' : 'T')} aria-label={`${player.name} oyuncusunu taşı`}>⇄</button><button onClick={onKick} aria-label={`${player.name} oyuncusunu at`}>×</button></div>}
  </article>;
}
