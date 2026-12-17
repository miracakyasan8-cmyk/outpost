import type { Difficulty, SkinRarity, SkinVariant, Team, WeaponId } from '../types';
import {
  RARITIES,
  SKIN_CATALOG,
  getSkinDef,
  type CollectibleRarity,
  type SkinDefinition,
} from './skinCatalog';

export const TEAMS: Record<Team, { name: string; agent: string; role: string }> = {
  CT: { name: 'Savunma (CT)', agent: 'Gölge', role: 'A ve B alanlarını koru.' },
  T: { name: 'Saldırı (T)', agent: 'Kum Fırtınası', role: 'İki alandan birine cihazı kur.' },
};

export const DIFFICULTIES: Record<Difficulty, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor',
  expert: 'Uzman',
};

export interface Finish {
  weapon: WeaponId;
  variant: SkinVariant;
}

export function finishName(_id: WeaponId, variant: SkinVariant): string {
  if (variant === 'default') return 'Standart';
  return getSkinDef(variant)?.name ?? 'Standart';
}

export function finishRarity(variant: SkinVariant): SkinRarity {
  if (variant === 'default') return 'default';
  return getSkinDef(variant)?.rarity ?? 'default';
}

export function finishRarityMeta(variant: SkinVariant) {
  return RARITIES[finishRarity(variant)];
}

export interface CaseDefinition {
  id: 'vanguard' | 'sandstorm';
  name: string;
  subtitle: string;
  cost: number;
  accent: string;
  bodyHex: number;
  trimHex: number;
  odds: Record<CollectibleRarity, number>;
}

export const CASES: Record<'vanguard' | 'sandstorm', CaseDefinition> = {
  vanguard: {
    id: 'vanguard',
    name: 'Öncü Operasyon Kasası',
    subtitle: 'Endüstriyel karbon ve güvenlik turuncusu zırhlı silah kasası.',
    cost: 250,
    accent: '#ff8a36',
    bodyHex: 0x262c34,
    trimHex: 0xf06e24,
    odds: { common: 48, super_rare: 26, rare: 16, epic: 7, legendary: 2.3, mythic: 0.6, elite: 0.1 },
  },
  sandstorm: {
    id: 'sandstorm',
    name: 'Çöl Fırtınası Kasası',
    subtitle: 'Yüksek nadirlik oranlı titanyum ve safir kaplamalı taktik kasa.',
    cost: 420,
    accent: '#59b5ff',
    bodyHex: 0x5c5347,
    trimHex: 0x3b86d1,
    odds: { common: 37, super_rare: 28, rare: 20, epic: 10, legendary: 3.7, mythic: 1.1, elite: 0.2 },
  },
};

export type CaseId = keyof typeof CASES;
export const CASE_IDS: CaseId[] = ['vanguard', 'sandstorm'];

export function casePool(id: CaseId): SkinDefinition[] {
  return SKIN_CATALOG.filter(s => s.caseId === id);
}

// Silent internal gates; never referenced by any UI copy or log output.
const RARITY_GATES: Partial<Record<CollectibleRarity, number>> = {
  legendary: 15,
  mythic: 25,
  elite: 35,
};

export function drawSkinFromCase(id: CaseId, random: () => number, openNumber = 1): SkinDefinition {
  const { odds } = CASES[id];
  const order: CollectibleRarity[] = ['common', 'super_rare', 'rare', 'epic', 'legendary', 'mythic', 'elite'];
  // Tiers whose gate is not met yet are removed from the pool entirely and their
  // share is redistributed proportionally across the remaining eligible tiers.
  const eligible = order.filter(tier => openNumber >= (RARITY_GATES[tier] ?? 1));
  const total = eligible.reduce((sum, tier) => sum + odds[tier], 0);
  const roll = random() * total;
  let acc = 0;
  let chosenRarity: CollectibleRarity = eligible[0];
  for (const tier of eligible) {
    acc += odds[tier];
    if (roll < acc) {
      chosenRarity = tier;
      break;
    }
  }
  const pool = casePool(id);
  const candidates = pool.filter(s => s.rarity === chosenRarity);
  if (!candidates.length) throw new Error(`Kasa havuzu eksik: ${id}/${chosenRarity}`);
  return candidates[Math.floor(random() * candidates.length)];
}
