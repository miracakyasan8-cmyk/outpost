import { useEffect, useState } from 'react';
import { Check, Keyboard, RotateCcw, X } from 'lucide-react';
import { ACTIONS, DEFAULT_BINDINGS, bindingLabel, isAllowedBinding, normalizeBinding, type GameAction } from '../../game/core/Keybindings';
import type { PlayerStore } from '../../game/progression/PlayerStore';
import type { GameSettings } from '../../game/types';

export function KeybindingsEditor({ store, settings }: { store: PlayerStore; settings: GameSettings }) {
  const [listening, setListening] = useState<GameAction | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => {
    if (!listening) return;
    const commit = (code: string) => {
      if (!isAllowedBinding(code)) {
        setMessage({ text: 'Bu tuş kullanılamaz. Başka bir tuş veya fare düğmesi dene.', error: true });
        return;
      }
      const result = store.rebind(listening, code);
      if (result.ok) {
        setListening(null);
        setMessage({ text: `${bindingLabel(code)} atandı${store.persistent ? ' ve kaydedildi' : ''}.`, error: false });
      } else setMessage({ text: result.conflict ? `Bu tuş “${result.conflict}” için kullanılıyor.` : 'Bu tuş atanamadı.', error: true });
    };
    const key = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') { setListening(null); setMessage(null); return; }
      if (event.repeat || event.metaKey || ['F5', 'F11', 'F12'].includes(event.code)) return;
      commit(normalizeBinding(event.code));
    };
    const mouse = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest('[data-cancel-capture]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      commit(`Mouse${event.button}`);
    };
    const context = (event: MouseEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
    const blur = () => setListening(null);
    window.addEventListener('keydown', key, true);
    window.addEventListener('mousedown', mouse, true);
    window.addEventListener('contextmenu', context, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('mousedown', mouse, true);
      window.removeEventListener('contextmenu', context, true);
      window.removeEventListener('blur', blur);
    };
  }, [listening, store]);

  return <section className="keybindings">
    <div className="keybindings-toolbar">
      <p><Keyboard size={17} />Bir atamaya tıkla, ardından yeni tuşa bas.</p>
      <button className="quiet" onClick={() => {
        store.settings({ bindings: { ...DEFAULT_BINDINGS } });
        setListening(null);
        setMessage({ text: 'Varsayılan tuşlar geri yüklendi.', error: false });
      }}><RotateCcw size={15} />Tümünü sıfırla</button>
    </div>
    <div className={`binding-message ${message?.error ? 'error' : ''}`} role="status" aria-live="polite">
      {message ? <>{message.error ? <X size={15} /> : <Check size={15} />}{message.text}</> : <span>ESC duraklatma için ayrılmıştır. Fare düğmeleri de atanabilir.</span>}
    </div>
    <div className="binding-groups">
      {['Hareket', 'Çatışma', 'Ekipman'].map(group => <div className="binding-group" key={group}>
        <h3>{group}</h3>
        {ACTIONS.filter(action => action.group === group).map(action => <div className={`binding-row ${listening === action.id ? 'listening' : ''}`} key={action.id}>
          <button className="binding-assign" onClick={() => { setListening(action.id); setMessage(null); }} aria-label={`${action.label} tuşunu değiştir, şu an ${bindingLabel(settings.bindings[action.id])}`}>
            <span>{action.label}</span>
            <kbd>{listening === action.id ? 'Tuşa basın…' : bindingLabel(settings.bindings[action.id])}</kbd>
          </button>
          {listening === action.id ? <button className="binding-reset" data-cancel-capture aria-label="Atamayı iptal et" onClick={() => { setListening(null); setMessage(null); }}><X size={15} /></button>
            : <button className="binding-reset" aria-label={`${action.label} varsayılana dön`} onClick={() => {
              store.resetBinding(action.id);
              setMessage({ text: `${action.label} varsayılana döndü.`, error: false });
            }}><RotateCcw size={14} /></button>}
        </div>)}
      </div>)}
    </div>
  </section>;
}
