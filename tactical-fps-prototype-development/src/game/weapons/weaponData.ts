import type { WeaponId, WeaponStats } from '../types';

const DEG = Math.PI / 180;

// Helper to convert [yawDeg, pitchDeg] pattern tables to radians
function toRadPattern(pts: Array<[number, number]>): ReadonlyArray<readonly [number, number]> {
  return pts.map(([x, y]) => [x * DEG, y * DEG] as const);
}

// Iconic AK-47 learnable "7-shaped" 30-round spray pattern (yaw, pitch in degrees)
const AK47_PATTERN = toRadPattern([
  [0.0, 0.0],
  [0.05, 0.55],
  [-0.08, 1.35],
  [-0.18, 2.25],
  [0.12, 3.15],
  [0.35, 3.95],
  [0.52, 4.55],
  [0.25, 4.95],
  [-0.35, 5.15],
  [-1.05, 5.22],
  [-1.65, 5.18],
  [-1.95, 5.25],
  [-1.6, 5.32],
  [-0.95, 5.28],
  [-0.15, 5.22],
  [0.75, 5.15],
  [1.45, 5.25],
  [1.95, 5.35],
  [2.15, 5.38],
  [1.85, 5.32],
  [1.25, 5.25],
  [0.45, 5.18],
  [-0.35, 5.25],
  [-1.05, 5.32],
  [-1.45, 5.35],
  [-1.15, 5.28],
  [-0.55, 5.22],
  [0.2, 5.26],
  [0.85, 5.32],
  [1.15, 5.35],
]);

// MP9 fast up-then-right SMG 30-round spray pattern
const MP9_PATTERN = toRadPattern([
  [0.0, 0.0],
  [0.08, 0.42],
  [0.18, 0.92],
  [0.32, 1.48],
  [0.52, 2.02],
  [0.75, 2.52],
  [0.95, 2.95],
  [1.12, 3.25],
  [0.88, 3.45],
  [0.42, 3.55],
  [-0.15, 3.52],
  [-0.65, 3.48],
  [-0.95, 3.58],
  [-0.72, 3.65],
  [-0.25, 3.62],
  [0.35, 3.55],
  [0.85, 3.62],
  [1.22, 3.68],
  [1.35, 3.72],
  [1.05, 3.68],
  [0.55, 3.62],
  [-0.05, 3.58],
  [-0.55, 3.64],
  [-0.85, 3.7],
  [-0.65, 3.68],
  [-0.2, 3.65],
  [0.3, 3.62],
  [0.7, 3.68],
  [0.95, 3.72],
  [1.05, 3.75],
]);

// Glock-18 compact 20-round semi-auto climb
const GLOCK_PATTERN = toRadPattern(
  Array.from({ length: 20 }, (_, i) => [
    Math.sin(i * 0.65) * Math.min(0.45, i * 0.06),
    Math.min(2.1, i * 0.28),
  ])
);

// Desert Eagle sharp vertical kick with tight horizontal drift
const DEAGLE_PATTERN = toRadPattern([
  [0.0, 0.0],
  [0.12, 1.45],
  [-0.22, 2.65],
  [0.35, 3.55],
  [-0.38, 4.15],
  [0.28, 4.55],
  [-0.18, 4.85],
]);

// AWP bolt-action recoil impulse
const AWP_PATTERN = toRadPattern([
  [0.0, 0.0],
  [0.15, 2.8],
  [-0.15, 2.8],
  [0.1, 2.8],
  [0.0, 2.8],
]);

export const WEAPONS: Record<WeaponId, WeaponStats> = {
  glock18: {
    id: 'glock18',
    name: 'Glock-18',
    categoryTr: 'Başlangıç Tabancası',
    slot: 'secondary',
    damage: 30,
    armorPenetration: 0.47,
    rpm: 400,
    magSize: 20,
    reserveMax: 120,
    price: 200,
    killAward: 300,
    automatic: false,
    reloadTime: 2.0,
    drawTime: 0.45,
    moveSpeed: 6.1, // 240 u/s
    baseInaccuracyStand: 0.0018,
    baseInaccuracyCrouch: 0.0011,
    moveInaccuracy: 0.014,
    jumpInaccuracy: 0.055,
    fireInaccuracy: 0.0055,
    recoveryTime: 0.28,
    recoilScale: 0.85,
    sprayPattern: GLOCK_PATTERN,
    rangeModifier: 0.94,
    commonSkin: {
      id: 'glock_sand_dune',
      name: 'Sand Dune',
      nameTr: 'Kum Tepesi',
      rarity: 'Consumer Grade',
      rarityTr: 'Tüketici Sınıfı (Common)',
      rarityColor: '#b0c3d9',
      description: 'Mat bej, açık kahverengi ve haki tonlarında hafif aşınmış sprey boya dokusu.',
    },
  },
  deagle: {
    id: 'deagle',
    name: 'Desert Eagle',
    categoryTr: 'Ağır Tabanca',
    slot: 'secondary',
    damage: 53,
    armorPenetration: 0.93,
    rpm: 267,
    magSize: 7,
    reserveMax: 35,
    price: 700,
    killAward: 300,
    automatic: false,
    reloadTime: 2.2,
    drawTime: 0.55,
    moveSpeed: 5.84, // 230 u/s
    baseInaccuracyStand: 0.0012,
    baseInaccuracyCrouch: 0.0006,
    moveInaccuracy: 0.042,
    jumpInaccuracy: 0.11,
    fireInaccuracy: 0.022,
    recoveryTime: 0.48,
    recoilScale: 1.35,
    sprayPattern: DEAGLE_PATTERN,
    rangeModifier: 0.93,
    commonSkin: {
      id: 'deagle_mudder',
      name: 'Mudder',
      nameTr: 'Çamurlu',
      rarity: 'Consumer Grade',
      rarityTr: 'Tüketici Sınıfı (Common)',
      rarityColor: '#b0c3d9',
      description: 'Endüstriyel gri zemin üzerine düzensiz zeytin yeşili ve çamur kahvesi kamuflaj lekeleri.',
    },
  },
  mp9: {
    id: 'mp9',
    name: 'MP9',
    categoryTr: 'Hafif Makineli (SMG)',
    slot: 'primary',
    damage: 26,
    armorPenetration: 0.6,
    rpm: 857,
    magSize: 30,
    reserveMax: 120,
    price: 1250,
    killAward: 600,
    automatic: true,
    reloadTime: 2.1,
    drawTime: 0.5,
    moveSpeed: 6.1, // 240 u/s
    baseInaccuracyStand: 0.0028,
    baseInaccuracyCrouch: 0.0018,
    moveInaccuracy: 0.015, // Forgiving run-and-gun
    jumpInaccuracy: 0.048,
    fireInaccuracy: 0.0042,
    recoveryTime: 0.26,
    recoilScale: 0.78,
    sprayPattern: MP9_PATTERN,
    rangeModifier: 0.92,
    commonSkin: {
      id: 'mp9_storm',
      name: 'Storm',
      nameTr: 'Fırtına',
      rarity: 'Consumer Grade',
      rarityTr: 'Tüketici Sınıfı (Common)',
      rarityColor: '#b0c3d9',
      description: 'Metalik koyu gri ve fırtına mavisi tonlarında, mat yüzeyli taktiksel kaplama.',
    },
  },
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    categoryTr: 'Saldırı Tüfeği',
    slot: 'primary',
    damage: 36,
    armorPenetration: 0.775,
    rpm: 600,
    magSize: 30,
    reserveMax: 90,
    price: 2700,
    killAward: 300,
    automatic: true,
    reloadTime: 2.4,
    drawTime: 0.6,
    moveSpeed: 5.46, // 215 u/s
    baseInaccuracyStand: 0.0007, // Pinpoint first-shot when standing still
    baseInaccuracyCrouch: 0.00035,
    moveInaccuracy: 0.052, // Strong penalty for running & shooting
    jumpInaccuracy: 0.125,
    fireInaccuracy: 0.0052,
    recoveryTime: 0.34,
    recoilScale: 1.0,
    sprayPattern: AK47_PATTERN,
    rangeModifier: 0.985, // Guarantees 1-tap helmet HS across full de_outpost sightlines
    noteTr: 'Kasklı rakibe tek kafa vuruşu öldürür',
    commonSkin: {
      id: 'ak47_safari_mesh',
      name: 'Safari Mesh',
      nameTr: 'Safari Ağı',
      rarity: 'Consumer Grade',
      rarityTr: 'Tüketici Sınıfı (Common)',
      rarityColor: '#b0c3d9',
      description: 'Koyu kahve boyalı ahşap; gövdede tel örgü şablonlu mat yeşil/bej sprey boya deseni.',
    },
  },
  awp: {
    id: 'awp',
    name: 'AWP',
    categoryTr: 'Keskin Nişancı Tüfeği',
    slot: 'primary',
    damage: 115,
    armorPenetration: 0.975,
    rpm: 41,
    magSize: 5,
    reserveMax: 30,
    price: 4750,
    killAward: 100,
    automatic: false,
    reloadTime: 3.1,
    drawTime: 0.78,
    moveSpeed: 5.08, // 200 u/s
    scopedMoveSpeed: 2.54, // 100 u/s
    baseInaccuracyStand: 0.0002, // Laser accurate when scoped & still
    baseInaccuracyCrouch: 0.0001,
    moveInaccuracy: 0.085,
    jumpInaccuracy: 0.19,
    fireInaccuracy: 0.03,
    unscopedInaccuracy: 0.068,
    recoveryTime: 0.45,
    recoilScale: 1.9,
    sprayPattern: AWP_PATTERN,
    zoomLevels: [30, 13.5], // Dual-stage scope (2.5x & 5.5x)
    rangeModifier: 0.99,
    noteTr: 'Çift kademeli dürbün (Sağ Tık)',
    commonSkin: {
      id: 'awp_safari_mesh',
      name: 'Safari Mesh',
      nameTr: 'Safari Ağı',
      rarity: 'Consumer Grade',
      rarityTr: 'Tüketici Sınıfı (Common)',
      rarityColor: '#b0c3d9',
      description: 'Tüm gövde ve dürbünde mat haki yeşil üzerine soluk sarı/bej tel örgü dokusu.',
    },
  },
};

export const WEAPON_ORDER: WeaponId[] = ['glock18', 'deagle', 'mp9', 'ak47', 'awp'];
