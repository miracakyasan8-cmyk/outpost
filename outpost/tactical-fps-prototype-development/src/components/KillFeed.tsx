import type { CSSProperties } from 'react';
import { Crosshair } from 'lucide-react';
import type { EquippedWeaponId, KillFeedEntry } from '../game/types';
import { KILL_FEED_FADE, WEAPON_FEED_THEMES } from '../game/weapons/killFeedTheme';

function WeaponGlyph({ id }: { id: EquippedWeaponId }) {
  switch (id) {
    case 'glock18':
      return (
        <svg viewBox="0 0 36 16" className="kf-glyph" aria-hidden="true">
          <path d="M5 3h22v4.2H18l-1.5 2.2h-4.2L10 14H5.2l2.3-6.8H5V3Zm9.2 4.2-.8 1.2h2.4l.7-1.2h-2.3Z" fill="currentColor" />
          <rect x="27" y="4" width="2.2" height="2" fill="currentColor" />
        </svg>
      );
    case 'deagle':
      return (
        <svg viewBox="0 0 36 16" className="kf-glyph" aria-hidden="true">
          <path d="M4 2.6h26.5l1.5 1.2v3.6H19.5l-1.4 2.4h-4.7L10.8 14.4H5.4l2.7-7H4V2.6Zm10.8 4.8-.7 1.3h2.8l.7-1.3h-2.8Z" fill="currentColor" />
          <rect x="22" y="1.6" width="6" height="1.2" fill="currentColor" />
        </svg>
      );
    case 'mp9':
      return (
        <svg viewBox="0 0 36 16" className="kf-glyph" aria-hidden="true">
          <path d="M2 5.4h5V3.5h19.5v2h4.2v1.6h-4.2v1.4h-3l.8 4h-2.4l-.8-4h-4.8l-1.2 6.2h-3l1.1-6.2H7V7H2V5.4Z" fill="currentColor" />
          <rect x="13" y="1.8" width="5" height="1.8" rx=".4" fill="currentColor" />
        </svg>
      );
    case 'ak47':
      return (
        <svg viewBox="0 0 40 16" className="kf-glyph kf-glyph-wide" aria-hidden="true">
          <path d="M1 7.2 8.5 5.4h17.5v-.9h5.2l1 1.1H38v1.5h-5.8v1.1H24.2c.4 2.3 1.4 4.1 2.7 5.6l-2.4 1c-1.7-1.8-2.9-4-3.3-6.6h-4.4l-1.7 4.4h-2.5l1.4-4.4H8.8L1 10.6V7.2Z" fill="currentColor" />
          <rect x="35.6" y="3.8" width="1.2" height="2" fill="currentColor" />
        </svg>
      );
    case 'awp':
      return (
        <svg viewBox="0 0 42 16" className="kf-glyph kf-glyph-wide" aria-hidden="true">
          <path d="M1 6.6h6.4l1.4-1.2h16.4v1H38.5v-.7H41v2.8h-2.5v-.7H25.2v1.1h-4.4v2.6h-3V8.9h-4.3l-1.6 3.2H9.6l1.1-2.8H7.2l-1.5 1.9H1V6.6Z" fill="currentColor" />
          <path d="M12.5 2.4h10.8l1.6-.6v3l-1.6-.6H12.5V2.4Z" fill="currentColor" />
          <rect x="14.5" y="4.1" width="1.3" height="1.5" fill="currentColor" />
          <rect x="20.4" y="4.1" width="1.3" height="1.5" fill="currentColor" />
        </svg>
      );
    case 'knife':
      return (
        <svg viewBox="0 0 36 16" className="kf-glyph" aria-hidden="true">
          <path d="M3 8.4h9.5V6.2h1.8v1.2l18.5-2.2c-2.2 2.9-6.6 4.7-12.6 5H14.3v1.6h-1.8V10.4H3V8.4Z" fill="currentColor" />
        </svg>
      );
  }
}

export function KillFeed({ entries }: { entries: KillFeedEntry[] }) {
  if (!entries.length) return null;

  return (
    <div className="kill-feed" role="log" aria-live="polite" aria-label="Öldürme akışı">
      {entries.map(entry => {
        const theme = WEAPON_FEED_THEMES[entry.weaponId];
        const remaining = Math.max(0, entry.ttl - entry.age);
        const expiring = remaining <= KILL_FEED_FADE;
        const progress = Math.max(0, Math.min(1, remaining / Math.max(0.1, entry.ttl)));
        const style = {
          '--kf-accent': theme.accent,
          '--kf-border': theme.border,
          '--kf-bg-from': theme.bgFrom,
          '--kf-bg-to': theme.bgTo,
          '--kf-badge-bg': theme.badgeBg,
          '--kf-badge-text': theme.badgeText,
          '--kf-glow': theme.glow,
        } as CSSProperties;

        return (
          <div
            key={entry.id}
            data-weapon={entry.weaponId}
            data-category={entry.weaponCategory}
            style={style}
            className={[
              'kill-feed-row',
              entry.isPlayerKill ? 'is-player-kill' : '',
              entry.isPlayerVictim ? 'is-player-victim' : '',
              expiring ? 'is-expiring' : '',
            ].filter(Boolean).join(' ')}
          >
            <span className={`kf-name kf-team-${entry.killerTeam.toLowerCase()}`}>
              {entry.killer}
            </span>
            <span className="kf-weapon" title={theme.labelTr}>
              <WeaponGlyph id={entry.weaponId} />
              <span>{entry.weaponName}</span>
            </span>
            {entry.headshot && (
              <span className="kf-headshot" aria-label="Kafa vuruşu" title="Kafa vuruşu">
                <Crosshair size={12} strokeWidth={2.5} />
              </span>
            )}
            <span className={`kf-name kf-team-${entry.victimTeam.toLowerCase()}`}>
              {entry.victim}
            </span>
            <i className="kf-life" style={{ transform: `scaleX(${progress.toFixed(3)})` }} aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
}
