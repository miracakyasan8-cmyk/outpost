import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GameEngine } from './game/core/GameEngine';
import { AudioEngine } from './game/core/AudioEngine';
import { PlayerStore, type Receipt } from './game/progression/PlayerStore';
import { normalizeBinding } from './game/core/Keybindings';
import { preloadSurfaces } from './game/render/assets';
import type { HudSnapshot } from './game/types';
import { TitleOverlay, type LobbyTab } from './components/TitleOverlay';
import { HudOverlay } from './components/HudOverlay';
import { TouchPad } from './components/TouchPad';
import { BuyMenu } from './components/BuyMenu';
import { PauseOverlay, ResultOverlay } from './components/PauseOverlay';
import { Dialog } from './components/lobby/Common';
import './styles/match.css';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const instance = useRef<GameEngine | null>(null);
  const [store] = useState(() => new PlayerStore());
  const [audio] = useState(() => new AudioEngine());
  const profile = useSyncExternalStore(store.subscribe, store.snapshot);
  const [snap, setSnap] = useState<HudSnapshot | null>(null);
  const [result, setResult] = useState<Receipt | null>(null);
  const [tab, setTab] = useState<LobbyTab>('play');
  const [loading, setLoading] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const engine = instance.current;
  const phase = snap?.phase ?? 'title';

  useEffect(() => {
    void preloadSurfaces();
    return () => { instance.current?.dispose(); instance.current = null; audio.dispose(); };
  }, [audio]);
  useEffect(() => {
    audio.setVolume(profile.settings.volume);
    audio.setMuted(profile.settings.muted);
    instance.current?.updateSettings(profile.settings);
  }, [profile.settings, audio]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented) return;
      // An open modal (e.g. the leave-match confirmation) owns Escape while visible.
      if (document.querySelector('dialog[open]')) return;
      const code = normalizeBinding(event.code);
      if (phase === 'buy' && (code === profile.settings.bindings.buy || code === 'Escape') || phase === 'paused' && code === 'Escape') {
        event.preventDefault();
        instance.current?.resume();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, profile.settings.bindings.buy]);

  async function start() {
    if (loading) return;
    audio.unlock();
    setLoading(true);
    setResult(null);
    try {
      if (!instance.current) {
        await preloadSurfaces();
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!canvas.current) return;
        instance.current = new GameEngine(canvas.current, setSnap, store, audio, setResult);
      }
      instance.current.startMatch();
    } catch (error) { console.error(error); setUnsupported(true); }
    finally { setLoading(false); }
  }
  function home(dest: LobbyTab = 'play') { setTab(dest); setResult(null); engine?.returnToTitle(); }

  return <div className="relative w-full h-full overflow-hidden">
    <canvas ref={canvas} className="absolute inset-0 w-full h-full outline-none cursor-crosshair touch-none" aria-label="de_outpost" />
    {phase === 'title' && <TitleOverlay profile={profile} store={store} audio={audio} tab={tab} navigate={setTab} loading={loading} onStart={start} />}
    {snap && engine && phase !== 'title' && <>
      {phase === 'playing' && <HudOverlay snap={snap} radarBlocks={engine.map.radarBlocks} bounds={engine.map.bounds} crosshairColor={profile.settings.crosshairColor} />}
      {phase === 'playing' && <TouchPad snap={snap} input={engine.input} />}
      {phase === 'buy' && <BuyMenu engine={engine} snap={snap} profile={profile} />}
      {phase === 'paused' && <PauseOverlay engine={engine} store={store} home={() => home()} />}
      {result && <ResultOverlay result={result} home={() => home()} replay={start} shop={() => home('shop')} />}
    </>}
    {unsupported && <Dialog title="Oyun başlatılamadı" close={() => setUnsupported(false)}><p>Üç boyutlu sahne yüklenemedi. WebGL 2 ve donanım hızlandırmanın tarayıcında açık olduğundan emin ol.</p></Dialog>}
  </div>;
}
export default App;
