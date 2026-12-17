import type { EquippedWeaponId, WeaponCategory } from '../types';

export const KILL_FEED_TTL = 4.8; // seconds (4-5s display lifetime)
export const KILL_FEED_FADE = 0.45; // seconds before expiry to fade out
export const KILL_FEED_MAX = 5;

export interface KillFeedTheme {
  category: WeaponCategory;
  labelTr: string;
  accent: string;
  border: string;
  bgFrom: string;
  bgTo: string;
  badgeBg: string;
  badgeText: string;
  glow: string;
}

export const WEAPON_FEED_THEMES: Record<EquippedWeaponId, KillFeedTheme> = {
  glock18: {
    category: 'pistol',
    labelTr: 'Tabanca',
    accent: '#7ea8cf',
    border: 'rgba(126, 168, 207, 0.48)',
    bgFrom: 'rgba(12, 20, 30, 0.86)',
    bgTo: 'rgba(34, 58, 84, 0.84)',
    badgeBg: 'rgba(126, 168, 207, 0.16)',
    badgeText: '#cde3f7',
    glow: 'rgba(126, 168, 207, 0.28)',
  },
  deagle: {
    category: 'heavy_pistol',
    labelTr: 'Ağır Tabanca',
    accent: '#eab849',
    border: 'rgba(234, 184, 73, 0.56)',
    bgFrom: 'rgba(21, 18, 12, 0.88)',
    bgTo: 'rgba(72, 52, 18, 0.85)',
    badgeBg: 'rgba(234, 184, 73, 0.18)',
    badgeText: '#ffe49e',
    glow: 'rgba(234, 184, 73, 0.30)',
  },
  mp9: {
    category: 'smg',
    labelTr: 'SMG',
    accent: '#2dd4bf',
    border: 'rgba(45, 212, 191, 0.54)',
    bgFrom: 'rgba(10, 22, 25, 0.88)',
    bgTo: 'rgba(17, 68, 66, 0.84)',
    badgeBg: 'rgba(45, 212, 191, 0.17)',
    badgeText: '#a5f7ec',
    glow: 'rgba(45, 212, 191, 0.28)',
  },
  ak47: {
    category: 'rifle',
    labelTr: 'Saldırı Tüfeği',
    accent: '#ff7b29',
    border: 'rgba(255, 123, 41, 0.58)',
    bgFrom: 'rgba(23, 15, 12, 0.88)',
    bgTo: 'rgba(82, 36, 15, 0.85)',
    badgeBg: 'rgba(255, 123, 41, 0.19)',
    badgeText: '#ffc69e',
    glow: 'rgba(255, 123, 41, 0.32)',
  },
  awp: {
    category: 'sniper',
    labelTr: 'Keskin Nişancı',
    accent: '#f0445e',
    border: 'rgba(240, 68, 94, 0.62)',
    bgFrom: 'rgba(24, 11, 17, 0.90)',
    bgTo: 'rgba(84, 19, 35, 0.86)',
    badgeBg: 'rgba(240, 68, 94, 0.20)',
    badgeText: '#ffb8c4',
    glow: 'rgba(240, 68, 94, 0.34)',
  },
  knife: {
    category: 'melee',
    labelTr: 'Yakın Dövüş',
    accent: '#b37dff',
    border: 'rgba(179, 125, 255, 0.58)',
    bgFrom: 'rgba(18, 13, 27, 0.90)',
    bgTo: 'rgba(60, 34, 94, 0.86)',
    badgeBg: 'rgba(179, 125, 255, 0.20)',
    badgeText: '#e1ccff',
    glow: 'rgba(179, 125, 255, 0.32)',
  },
};

export function getWeaponCategory(weaponId: EquippedWeaponId): WeaponCategory {
  return WEAPON_FEED_THEMES[weaponId].category;
}
