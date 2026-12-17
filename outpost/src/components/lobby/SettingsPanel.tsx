import { useState } from 'react';
import { Keyboard, SlidersHorizontal } from 'lucide-react';
import type { PlayerStore } from '../../game/progression/PlayerStore';
import type { GameSettings } from '../../game/types';
import { Preferences } from './Common';
import { KeybindingsEditor } from './Keybindings';

export function SettingsPanel({ store, settings, update, compact = false }: {
  store: PlayerStore; settings: GameSettings; update: (patch: Partial<GameSettings>) => void; compact?: boolean;
}) {
  const [tab, setTab] = useState<'general' | 'keys'>('general');
  return <div className={compact ? 'settings-panel compact' : 'vault settings-view'}>
    {!compact && <header className="vault-header"><h1 className="vault-title">AYARLAR</h1></header>}
    <div className="settings-tabs segment" role="tablist" aria-label="Ayar bölümleri">
      <button role="tab" aria-selected={tab === 'general'} onClick={() => setTab('general')}><SlidersHorizontal size={16} />Genel</button>
      <button role="tab" aria-selected={tab === 'keys'} onClick={() => setTab('keys')}><Keyboard size={17} />Tuş Atamaları</button>
    </div>
    {tab === 'general' ? <div className="general-settings"><Preferences settings={settings} update={update} />
      <p className="settings-note">{store.persistent ? 'Tercihlerin bu tarayıcıda otomatik saklanır.' : 'Tarayıcı depolaması kapalı; tercihler yalnızca bu oturumda tutulur.'}</p>
    </div> : <KeybindingsEditor store={store} settings={settings} />}
  </div>;
}
