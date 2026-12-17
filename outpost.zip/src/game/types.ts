import type * as THREE from 'three';

import type { Keybindings } from './core/Keybindings';

export type Team = 'T' | 'CT';
export type GameMode = 'competitive';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type BotStyle = 'aggressive' | 'defensive' | 'balanced' | 'tactical';
export type GamePhase = 'title' | 'playing' | 'buy' | 'paused' | 'results';
export type RoundState = 'freezetime' | 'live' | 'bomb_planted' | 'round_over' | 'match_over';

export type WeaponId = 'glock18' | 'deagle' | 'mp9' | 'ak47' | 'awp';
export type EquippedWeaponId = WeaponId | 'knife';
export type WeaponCategory = 'pistol' | 'heavy_pistol' | 'smg' | 'rifle' | 'sniper' | 'melee';
export type WeaponSlot = 'primary' | 'secondary' | 'melee';
export type SkinRarity = 'default' | 'common' | 'rare' | 'super_rare' | 'epic' | 'legendary' | 'mythic' | 'elite';
export type SkinVariant = string; // 'default' or skin id from the skin catalog
export type HitZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg';
export type AvatarId = 'raven' | 'viper' | 'aegis' | 'falcon' | 'ghost' | 'anvil' | 'spectre' | 'crown';

export interface SkinMeta {
  id: string;
  name: string;
  nameTr: string;
  rarity: string;
  rarityTr: string;
  rarityColor: string;
  description: string;
}

export interface WeaponStats {
  id: WeaponId;
  name: string;
  categoryTr: string;
  slot: WeaponSlot;
  damage: number;
  armorPenetration: number; // 0..1 (e.g. 0.775 = 77.5%)
  rpm: number;
  magSize: number;
  reserveMax: number;
  price: number;
  killAward: number;
  automatic: boolean;
  reloadTime: number; // seconds
  drawTime: number; // seconds
  moveSpeed: number; // m/s (CS2 250u = ~6.35 m/s)
  scopedMoveSpeed?: number;
  // Inaccuracy in radians (half-angle cone)
  baseInaccuracyStand: number;
  baseInaccuracyCrouch: number;
  moveInaccuracy: number;
  jumpInaccuracy: number;
  fireInaccuracy: number;
  unscopedInaccuracy?: number;
  recoveryTime: number; // seconds for inaccuracy decay
  recoilScale: number;
  // Deterministic learnable spray pattern: [yawOffsetRad, pitchOffsetRad] cumulative per shot
  sprayPattern: ReadonlyArray<readonly [number, number]>;
  zoomLevels?: readonly number[]; // FOV degrees, e.g. [30, 14]
  rangeModifier: number; // CS2-style gentle decay per 12.7m (500u)
  commonSkin: SkinMeta;
  noteTr?: string;
}

export interface WeaponInstance {
  id: WeaponId;
  ammo: number;
  reserve: number;
}

export interface DamageResult {
  rawDamage: number;
  healthDamage: number;
  armorDamage: number;
  hitZone: HitZone;
  armoredHit: boolean;
  helmetHit: boolean;
  lethal: boolean;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: string;
  /** True for walkable steps/platforms */
  walkable?: boolean;
}

export interface ZoneRect {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapBuildResult {
  group: THREE.Group;
  colliders: BoxCollider[];
  raycastMeshes: THREE.Object3D[];
  tSpawns: THREE.Vector3[];
  ctSpawns: THREE.Vector3[];
  bombSites: { A: ZoneRect; B: ZoneRect };
  buyZones: { T: ZoneRect; CT: ZoneRect };
  callouts: ZoneRect[];
  radarBlocks: Array<{
    x: number;
    z: number;
    w: number;
    d: number;
    kind: 'wall' | 'cover' | 'tunnel' | 'siteA' | 'siteB' | 'spawnT' | 'spawnCT' | 'platform';
  }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}



export interface RadarBlip {
  x: number;
  z: number;
  yaw: number;
  team: Team;
  isPlayer: boolean;
  alive: boolean;
  spotted: boolean;
  hasBomb?: boolean;
}

export interface HitFeedback {
  id: number;
  headshot: boolean;
  kill: boolean;
  armored: boolean;
  damage: number;
  zone: HitZone;
}

export interface KillNotice {
  id: number;
  victim: string;
  headshot: boolean;
  weapon: string;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  killerTeam: Team;
  victim: string;
  victimTeam: Team;
  weaponId: EquippedWeaponId;
  weaponName: string;
  weaponCategory: WeaponCategory;
  headshot: boolean;
  isPlayerKill: boolean;
  isPlayerVictim: boolean;
  age: number;
  ttl: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  roundState: RoundState;
  roundTimer: number;
  bombTimer: number;
  scoreT: number;
  scoreCT: number;
  playerTeam: Team;
  aliveT: boolean[];
  aliveCT: boolean[];
  hp: number;
  armor: number;
  hasHelmet: boolean;
  money: number;
  alive: boolean;
  activeSlot: WeaponSlot;
  primary: WeaponInstance | null;
  secondary: WeaponInstance | null;
  activeWeaponId: EquippedWeaponId;
  ammo: number | null;
  reserve: number | null;
  reloading: boolean;
  reloadProgress: number;
  scopeLevel: 0 | 1 | 2;
  crosshairGapPx: number;
  canBuy: boolean;
  inBombSite: 'A' | 'B' | null;
  hasBomb: boolean;
  bombCarrierName: string | null;
  canDefuse: boolean;
  actionProgress: number;
  hitFeedback: HitFeedback | null;
  killNotice: KillNotice | null;
  killFeed: KillFeedEntry[];
  damageFlash: number;
  damageAngle: number;
  radarBlips: RadarBlip[];
  bombPos: { x: number; z: number } | null;
  canSpectate: boolean;
}

export interface GameSettings {
  sensitivity: number;
  volume: number;
  muted: boolean;
  crosshairColor: string;
  quality: 'auto' | 'high' | 'balanced';
  bindings: Keybindings;
}
