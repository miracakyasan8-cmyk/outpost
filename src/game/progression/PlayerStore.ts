import type { AvatarId, BotStyle, Difficulty, GameSettings, SkinVariant, Team, WeaponId } from '../types';
import { WEAPON_ORDER } from '../weapons/weaponData';
import { DEFAULT_BINDINGS, sanitizeBindings, ACTIONS, isAllowedBinding, type GameAction } from '../core/Keybindings';
import { AVATARS } from './avatars';
import { CASES, DIFFICULTIES, TEAMS, drawSkinFromCase, type CaseId, type Finish } from './catalog';
import { getSkinDef, RARITIES } from './skinCatalog';

export interface MatchOptions {
  team: Team;
  mode: 'competitive';
  difficulty: Difficulty;
  botStyle: BotStyle;
}

export interface MatchResult extends MatchOptions {
  scoreT: number;
  scoreCT: number;
  kills: number;
  deaths: number;
  headshots: number;
  won: boolean;
}

export type Receipt = MatchResult & { xp: number; credits: number };

export interface Profile {
  name: string;
  avatar: AvatarId;
  credits: number;
  showcase: Finish;
  equipped: Record<WeaponId, SkinVariant>;
  unlocked: Record<string, number>;
  favorite: WeaponId;
  settings: GameSettings;
  match: MatchOptions;
  stats: { played: number; won: number; kills: number; headshots: number; xp: number };
  opens: number;
}

export const STORE_KEY = 'outpost.player.v3';
const PLAYER_ID_KEY = 'outpost.player.id.v1';

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.35,
  volume: 0.55,
  muted: false,
  crosshairColor: '#38f58a',
  quality: 'auto',
  bindings: { ...DEFAULT_BINDINGS },
};

function fresh(): Profile {
  return {
    name: 'Kuzgun',
    avatar: 'raven',
    credits: 2500,
    showcase: { weapon: 'ak47', variant: 'default' },
    equipped: {
      glock18: 'default',
      deagle: 'default',
      mp9: 'default',
      ak47: 'default',
      awp: 'default',
    },
    unlocked: {},
    favorite: 'ak47',
    settings: { ...DEFAULT_SETTINGS, bindings: { ...DEFAULT_BINDINGS } },
    match: { team: 'CT', mode: 'competitive', difficulty: 'medium', botStyle: 'tactical' },
    stats: { played: 0, won: 0, kills: 0, headshots: 0, xp: 0 },
    opens: 0,
  };
}

const count = (value: unknown, fallback = 0) =>
  typeof value === 'number' && value >= 0 && Number.isSafeInteger(value) ? value : fallback;

function readProfile(raw: string | null): Profile {
  const profile = fresh();
  if (!raw) return profile;
  const old = JSON.parse(raw) as Partial<Profile>;
  if (!old || typeof old !== 'object') return profile;

  if (typeof old.name === 'string' && old.name.trim()) {
    profile.name = old.name.trim().slice(0, 16);
  }
  if (old.avatar && AVATARS.some(a => a.id === old.avatar)) {
    profile.avatar = old.avatar;
  }
  profile.credits = count(old.credits, profile.credits);
  if (old.favorite && WEAPON_ORDER.includes(old.favorite)) {
    profile.favorite = old.favorite;
  }

  if (old.unlocked && typeof old.unlocked === 'object') {
    for (const [id, n] of Object.entries(old.unlocked)) {
      const def = getSkinDef(id);
      const qty = count(n);
      if (def && qty > 0) profile.unlocked[id] = qty;
    }
  }

  if (old.equipped && typeof old.equipped === 'object') {
    for (const w of WEAPON_ORDER) {
      const v = old.equipped[w];
      if (v === 'default' || (typeof v === 'string' && profile.unlocked[v] && getSkinDef(v)?.weapon === w)) {
        profile.equipped[w] = v;
      }
    }
  }

  if (old.showcase && WEAPON_ORDER.includes(old.showcase.weapon)) {
    const v = old.showcase.variant;
    const valid = v === 'default' || (profile.unlocked[v] && getSkinDef(v)?.weapon === old.showcase.weapon);
    profile.showcase = { weapon: old.showcase.weapon, variant: valid ? v : 'default' };
    profile.favorite = profile.showcase.weapon;
  } else {
    profile.showcase = { weapon: profile.favorite, variant: profile.equipped[profile.favorite] };
  }

  for (const key of ['played', 'won', 'kills', 'headshots', 'xp'] as const) {
    profile.stats[key] = count(old.stats?.[key]);
  }
  profile.opens = count(old.opens);
  if (old.match && Object.keys(TEAMS).includes(old.match.team) && Object.keys(DIFFICULTIES).includes(old.match.difficulty)) {
    profile.match = {
      team: old.match.team,
      difficulty: old.match.difficulty,
      botStyle: ['aggressive', 'defensive', 'balanced', 'tactical'].includes(old.match.botStyle) ? old.match.botStyle : 'tactical',
      mode: 'competitive',
    };
  }
  const s = old.settings;
  if (s && typeof s === 'object') {
    if (typeof s.volume === 'number' && Number.isFinite(s.volume)) profile.settings.volume = Math.max(0, Math.min(1, s.volume));
    if (typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity)) profile.settings.sensitivity = Math.max(0.3, Math.min(3.5, s.sensitivity));
    if (typeof s.muted === 'boolean') profile.settings.muted = s.muted;
    if (['auto', 'balanced', 'high'].includes(s.quality)) profile.settings.quality = s.quality;
    if (/^#[a-f\d]{6}$/i.test(s.crosshairColor)) profile.settings.crosshairColor = s.crosshairColor;
    profile.settings.bindings = sanitizeBindings(s.bindings);
  }
  return profile;
}

function randomUnit(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

export interface CaseDropResult {
  weapon: WeaponId;
  skinId: string;
  duplicate: boolean;
  bonusCredits: number;
}

export class PlayerStore {
  private state: Profile;
  private listeners = new Set<() => void>();
  private adminEntryListeners = new Set<() => void>();
  private storage?: Pick<Storage, 'getItem' | 'setItem'>;
  public readonly playerId: string;
  private adminEntryEnabled = false;
  public persistent = true;

  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    let playerId: string = crypto.randomUUID();
    try {
      this.storage = storage ?? window.localStorage;
      const existingId = this.storage.getItem(PLAYER_ID_KEY);
      if (existingId && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existingId)) {
        playerId = existingId;
      } else {
        this.storage.setItem(PLAYER_ID_KEY, playerId);
      }
      let raw = this.storage.getItem(STORE_KEY);
      if (!raw) {
        const legacy = this.storage.getItem('outpost.player.v2') ?? this.storage.getItem('outpost.player.v1');
        if (legacy) {
          const migrated = readProfile(legacy);
          this.storage.setItem(STORE_KEY, JSON.stringify(migrated));
          raw = JSON.stringify(migrated);
        }
      }
      this.state = readProfile(raw);
    } catch {
      this.state = fresh();
      this.persistent = !!this.storage;
    }
    this.playerId = playerId;
  }

  public snapshot = () => this.state;
  public subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  public subscribeAdminEntry = (fn: () => void) => {
    this.adminEntryListeners.add(fn);
    return () => { this.adminEntryListeners.delete(fn); };
  };
  public adminEntrySnapshot = () => this.adminEntryEnabled;

  private commit(patch: Partial<Profile>) {
    this.state = { ...this.state, ...patch };
    try {
      this.storage?.setItem(STORE_KEY, JSON.stringify(this.state));
    } catch {
      this.persistent = false;
    }
    this.listeners.forEach(fn => fn());
  }

  public configure(patch: Partial<Pick<MatchOptions, 'team' | 'difficulty' | 'botStyle'>>) {
    this.commit({ match: { ...this.state.match, ...patch, mode: 'competitive' } });
  }

  public settings(patch: Partial<GameSettings>) {
    const next = { ...this.state.settings, ...patch };
    next.bindings = sanitizeBindings(patch.bindings ?? next.bindings);
    this.commit({ settings: next });
  }

  public rebind(action: GameAction, rawCode: string): { ok: boolean; conflict?: string } {
    const code = rawCode.replace(/^(Control|Shift|Alt)Right$/, '$1Left');
    if (!isAllowedBinding(code)) return { ok: false };
    const conflict = (Object.keys(this.state.settings.bindings) as GameAction[]).find(
      key => key !== action && this.state.settings.bindings[key] === code
    );
    if (conflict) return { ok: false, conflict: ACTIONS.find(a => a.id === conflict)?.label ?? conflict };
    this.settings({ bindings: { ...this.state.settings.bindings, [action]: code } });
    return { ok: true };
  }

  public resetBinding(action: GameAction) {
    const bindings = { ...this.state.settings.bindings };
    const code = DEFAULT_BINDINGS[action];
    const conflict = (Object.keys(bindings) as GameAction[]).find(key => key !== action && bindings[key] === code);
    if (conflict) bindings[conflict] = bindings[action];
    bindings[action] = code;
    this.settings({ bindings });
  }

  public rename(name: string) {
    if (name.trim()) this.commit({ name: name.trim().slice(0, 16) });
  }

  /** Consumes the hidden settings trigger without ever writing it into profile data. */
  public submitName(name: string): boolean {
    if (name.trim().toLowerCase() === 'adminforgame') {
      this.adminEntryEnabled = true;
      this.adminEntryListeners.forEach(fn => fn());
      return true;
    }
    this.rename(name);
    return false;
  }

  public get canRevealAdminEntry(): boolean {
    return this.adminEntryEnabled;
  }

  /** Apply only the server-validated economy fields; the rest of the profile stays local. */
  public applyAdminProfile(profile: { credits: number; xp: number }) {
    const credits = count(profile.credits, this.state.credits);
    const xp = count(profile.xp, this.state.stats.xp);
    this.commit({ credits, stats: { ...this.state.stats, xp } });
  }

  public setAvatar(avatar: AvatarId) {
    if (AVATARS.some(a => a.id === avatar)) this.commit({ avatar });
  }

  public isUnlocked(weapon: WeaponId, variant: SkinVariant): boolean {
    if (variant === 'default') return true;
    const def = getSkinDef(variant);
    return !!def && def.weapon === weapon && (this.state.unlocked[variant] ?? 0) > 0;
  }

  public equipSkin(weapon: WeaponId, variant: SkinVariant): boolean {
    if (!this.isUnlocked(weapon, variant)) return false;
    this.commit({
      equipped: { ...this.state.equipped, [weapon]: variant },
    });
    return true;
  }

  public setShowcase(finish: Finish): boolean {
    if (!this.isUnlocked(finish.weapon, finish.variant)) return false;
    this.commit({
      showcase: finish,
      favorite: finish.weapon,
      equipped: { ...this.state.equipped, [finish.weapon]: finish.variant },
    });
    return true;
  }

  public unlockedList(): Finish[] {
    const list: Finish[] = WEAPON_ORDER.map(w => ({ weapon: w, variant: 'default' }));
    for (const id of Object.keys(this.state.unlocked)) {
      const def = getSkinDef(id);
      if (def && this.state.unlocked[id] > 0) {
        list.push({ weapon: def.weapon, variant: def.id });
      }
    }
    return list.sort((a, b) => {
      const ra = a.variant === 'default' ? 0 : RARITIES[getSkinDef(a.variant)!.rarity].order;
      const rb = b.variant === 'default' ? 0 : RARITIES[getSkinDef(b.variant)!.rarity].order;
      return rb - ra;
    });
  }

  public openCase(caseId: CaseId, random = randomUnit): CaseDropResult | null {
    const def = CASES[caseId];
    if (this.state.credits < def.cost) return null;
    const opens = this.state.opens + 1;
    const drop = drawSkinFromCase(caseId, random, opens);
    const alreadyOwned = (this.state.unlocked[drop.id] ?? 0) > 0;
    const bonusTable = { common: 20, rare: 60, super_rare: 120, epic: 220, legendary: 380, mythic: 650, elite: 1200 };
    const bonusCredits = alreadyOwned ? bonusTable[drop.rarity] : 0;
    this.commit({
      credits: this.state.credits - def.cost + bonusCredits,
      opens,
      unlocked: { ...this.state.unlocked, [drop.id]: (this.state.unlocked[drop.id] ?? 0) + 1 },
    });
    return { weapon: drop.weapon, skinId: drop.id, duplicate: alreadyOwned, bonusCredits };
  }

  public reward(result: MatchResult): Receipt {
    const { stats } = this.state;
    const credits = (result.won ? 450 : 220) + result.kills * 25 + result.headshots * 15;
    const xp = (result.won ? 180 : 95) + 20 * result.kills + 10 * result.headshots;
    this.commit({
      credits: this.state.credits + credits,
      stats: {
        played: stats.played + 1,
        won: stats.won + Number(result.won),
        kills: stats.kills + result.kills,
        headshots: stats.headshots + result.headshots,
        xp: stats.xp + xp,
      },
    });
    return { ...result, credits, xp };
  }
}
