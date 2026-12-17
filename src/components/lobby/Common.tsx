import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronDown, MousePointer2, Volume2, VolumeX, X } from 'lucide-react';
import type { GameSettings } from '../../game/types';
import { DEFAULT_SETTINGS } from '../../game/progression/PlayerStore';
import type { Finish } from '../../game/progression/catalog';
import { finishName } from '../../game/progression/catalog';
import { getSkinDef, RARITIES } from '../../game/progression/skinCatalog';
import { itemThumbs } from '../../game/render/ItemThumbnailCache';
import { WEAPONS } from '../../game/weapons/weaponData';

export const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
export const format = (num: number) => num.toLocaleString('tr-TR');
export const tint = (color: string) => ({ '--tint': color } as CSSProperties);

export function Coin({ amount }: { amount: number }) {
  return (
    <span className="credits" aria-label={`${format(amount)} kredi`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 1 22 6.5v11L12 23 2 17.5v-11z" fill="currentColor" />
        <path d="M12 3.8 19.5 8v8L12 20.2 4.5 16V8z" fill="#372411" />
        <path d="M11.4 6.8h5.4l-1 2.5H12L9.7 14.6H14l-1.2 2.6H7.3L6.6 15l3-6.8z" fill="currentColor" />
      </svg>
      {format(amount)}
    </span>
  );
}

export function ItemImage({ finish, className }: { finish: Finish; className?: string }) {
  const { weapon, variant } = finish;
  const cached = variant === 'default' ? `./art/items/${weapon}-default.webp` : itemThumbs.getCached(weapon, variant);
  const [src, setSrc] = useState<string>(() => cached ?? itemThumbs.getSwatch(weapon, variant));
  const rarity = getSkinDef(variant)?.rarity;
  const energized = !!rarity && RARITIES[rarity].order >= RARITIES.epic.order;

  useEffect(() => {
    if (variant === 'default') {
      setSrc(`./art/items/${weapon}-default.webp`);
      return;
    }
    const hit = itemThumbs.getCached(weapon, variant);
    if (hit) {
      setSrc(hit);
      return;
    }
    setSrc(itemThumbs.getSwatch(weapon, variant));
    const frame = requestAnimationFrame(() => {
      setSrc(itemThumbs.render(weapon, variant));
    });
    return () => cancelAnimationFrame(frame);
  }, [weapon, variant]);

  const style = energized && rarity
    ? ({ '--tint': RARITIES[rarity].color, '--skin-mask': `url("${src}")` } as CSSProperties)
    : undefined;
  return <span className={`item-image-shell${energized ? ` skin-energy-skin rarity-${rarity}` : ''}`} style={style}>
    <img
      draggable="false"
      className={`item-image ${className ?? ''}`}
      alt={`${WEAPONS[weapon].name} | ${finishName(weapon, variant)}`}
      src={src}
    />
  </span>;
}

export function Stripes() {
  return (
    <span className="signal-stripes" aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="eyebrow">
      <Stripes />
      {children}
    </div>
  );
}

export function Dialog({
  children,
  close,
  title,
  wide,
  locked = false,
  fullscreen = false,
  back,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
  wide?: boolean;
  locked?: boolean;
  fullscreen?: boolean;
  back?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'game-dialog tactical-scroll' + (wide ? ' wide-dialog' : '') + (fullscreen ? ' fullscreen-dialog' : '')}
      aria-label={title}
      onCancel={event => {
        event.preventDefault();
        if (!locked) close();
      }}
      onPointerDown={event => {
        if (event.target === ref.current && !locked) close();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-title">
          <div className="dialog-title-start">
            {back && (
              <button type="button" className="dialog-back" aria-label="Geri" onClick={back}>
                <ArrowLeft size={19} />
                <span>Geri</span>
              </button>
            )}
            <Eyebrow>{title}</Eyebrow>
          </div>
          {!locked && (
            <button className="icon-btn" aria-label="Kapat" onClick={close}>
              <X size={20} />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}

export interface Choice<T> {
  id: T;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

export function Selector<T extends string>({
  title,
  icon,
  current,
  choices,
  onChange,
}: {
  title: string;
  icon?: ReactNode;
  current: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = choices.find(choice => choice.id === current)!;
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div
      ref={ref}
      className={`selector ${open ? 'expanded' : ''}`}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setOpen(false);
          trigger.current?.focus();
        }
        if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
          event.preventDefault();
          if (!open) {
            setOpen(true);
            return;
          }
          const nodes = Array.from(ref.current!.querySelectorAll<HTMLButtonElement>('[role="option"]'));
          const index = nodes.indexOf(document.activeElement as HTMLButtonElement);
          nodes[(index + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="select-face"
        aria-label={`${title}: ${selected.label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="select-label">
          {icon}
          {title}
        </span>
        <span className="select-value">
          {selected.icon}
          {selected.label}
        </span>
        <span className="menu-chevron">
          <ChevronDown size={17} strokeWidth={2.2} />
        </span>
      </button>
      {open && (
        <div className="select-options" role="listbox" aria-label={title}>
          {choices.map(item => (
            <button
              key={item.id}
              role="option"
              aria-selected={item.id === current}
              onClick={() => {
                onChange(item.id);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              {item.icon}
              <span>
                {item.label}
                {item.detail && <small>{item.detail}</small>}
              </span>
              {item.id === current && <Check className="ml-auto text-accent" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const COLORS = ['#38f58a', '#22d3ee', '#facc15', '#fb7185', '#ffffff'];

export function Preferences({
  settings,
  update,
}: {
  settings: GameSettings;
  update: (patch: Partial<GameSettings>) => void;
}) {
  return (
    <div className="preferences">
      <div className="settings-row">
        <label htmlFor="sensitivity">
          <MousePointer2 />
          Hassasiyet
        </label>
        <input
          type="range"
          id="sensitivity"
          min={0.3}
          max={3.5}
          step={0.05}
          value={settings.sensitivity}
          onChange={event => update({ sensitivity: +event.target.value })}
        />
        <output>{settings.sensitivity.toFixed(2)}</output>
      </div>
      <div className="settings-row">
        <button
          onClick={() => update({ muted: !settings.muted })}
          aria-label={settings.muted ? 'Sesi aç' : 'Sesi kapat'}
        >
          {settings.muted ? <VolumeX /> : <Volume2 />}Ses seviyesi
        </button>
        <input
          aria-label="Ses seviyesi"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={settings.muted ? 0 : settings.volume}
          onChange={event => update({ volume: +event.target.value, muted: false })}
        />
        <output>%{settings.muted ? 0 : Math.round(settings.volume * 100)}</output>
      </div>
      <div className="settings-row">
        <span>Grafik kalitesi</span>
        <div className="segment ml-auto">
          {(['auto', 'balanced', 'high'] as const).map(value => (
            <button
              key={value}
              aria-pressed={settings.quality === value}
              onClick={() => update({ quality: value })}
            >
              {value === 'auto' ? 'Otomatik' : value === 'high' ? 'Yüksek' : 'Dengeli'}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <span>Nişangah rengi</span>
        <div className="flex ml-auto gap-2">
          {COLORS.map((color, index) => (
            <button
              key={color}
              style={{ backgroundColor: color }}
              className="color-choice"
              onClick={() => update({ crosshairColor: color })}
              aria-pressed={settings.crosshairColor === color}
              aria-label={['Yeşil', 'Mavi', 'Sarı', 'Kırmızı', 'Beyaz'][index]}
            />
          ))}
        </div>
      </div>
      <div className="settings-actions">
        <button
          className="quiet"
          onClick={() => update({ ...DEFAULT_SETTINGS, bindings: settings.bindings })}
        >
          Varsayılana dön
        </button>
      </div>
    </div>
  );
}
