import type { SkinRarity, WeaponId } from '../types';

export type CollectibleRarity = Exclude<SkinRarity, 'default'>;

export type PatternStyle =
  | 'sand_dune'
  | 'mudder'
  | 'storm'
  | 'safari_mesh'
  | 'camo_hex'
  | 'urban_digicam'
  | 'hazard_stripe'
  | 'carbon_weave'
  | 'anodized_fade'
  | 'damascus'
  | 'tiger_claw'
  | 'circuit_pulse'
  | 'plasma_core'
  | 'obsidian_gold'
  | 'dragon_scale'
  | 'ice_facet'
  | 'lava_vein'
  | 'cyber_grid'
  | 'neon_pulse'
  | 'mil_camo'
  | 'galaxy_swirl'
  | 'dark_energy'
  | 'crystal_shard'
  | 'gold_filagree'
  | 'wood_grain';

export type GeometryModId =
  | 'epic_machined'
  | 'mythic_reactor'
  | 'mythic_prism'
  | 'mythic_spear'
  | 'elite_sovereign'
  | 'legend_gold'
  | 'legend_dragon'
  | 'legend_crystal'
  | 'legend_lava'
  | 'legend_neon'
  | 'legend_galaxy'
  | 'elite_abyss';

export interface RarityMeta {
  id: SkinRarity;
  name: string;
  color: string;
  glow: string;
  order: number;
}

export const RARITIES: Record<SkinRarity, RarityMeta> = {
  default:    { id: 'default',    name: 'Standart',    color: '#9aa5b1', glow: '#9aa5b130', order: 0 },
  common:     { id: 'common',     name: 'Yaygın',      color: '#a9b1ba', glow: '#a9b1ba24', order: 1 },
  super_rare: { id: 'super_rare', name: 'Sıradışı',    color: '#55a8ff', glow: '#55a8ff38', order: 2 },
  rare:       { id: 'rare',       name: 'Nadir',       color: '#8f5aff', glow: '#8f5aff40', order: 3 },
  epic:       { id: 'epic',       name: 'Destansı',    color: '#d946ef', glow: '#d946ef48', order: 4 },
  legendary:  { id: 'legendary',  name: 'Efsanevi',    color: '#ef4444', glow: '#ef44444d', order: 5 },
  mythic:     { id: 'mythic',     name: 'Mitik',       color: '#ff9626', glow: '#ff962659', order: 6 },
  elite:      { id: 'elite',      name: 'Gizemli',     color: '#ffd644', glow: '#ffd64466', order: 7 },
};

export const COLLECTIBLE_RARITIES: CollectibleRarity[] = [
  'common', 'super_rare', 'rare', 'epic', 'legendary', 'mythic', 'elite',
];

export interface SkinDefinition {
  id: string;
  weapon: WeaponId;
  name: string;
  rarity: CollectibleRarity;
  caseId: 'vanguard' | 'sandstorm';
  pattern: PatternStyle;
  colors: readonly [string, string, string, string]; // base, secondary, accent, trim
  metalness: number;
  roughness: number;
  emissive?: number;
  seed: number;
  geometryMod?: GeometryModId;
  description: string;
}

type ThemeSeed = {
  name: string;
  pattern: PatternStyle;
  colors: readonly [string, string, string, string];
  metalness: number;
  roughness: number;
  emissive?: number;
  geometryMod?: GeometryModId;
  desc: string;
};

const COMMON_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'Saha Atlası', pattern: 'mil_camo', colors: ['#46513b', '#687052', '#a29369', '#242a22'], metalness: 0.12, roughness: 0.88, desc: 'Yıpranmış saha boyası ve mat askeri kamuflaj.' },
    { name: 'Grafit Kabuğu', pattern: 'carbon_weave', colors: ['#33383d', '#202428', '#59636b', '#121519'], metalness: 0.42, roughness: 0.62, desc: 'İnce karbon dokulu, düşük parlaklıklı sürgü.' },
  ],
  deagle: [
    { name: 'Kumtaşı', pattern: 'sand_dune', colors: ['#aa9675', '#78694f', '#c7b38e', '#343029'], metalness: 0.12, roughness: 0.86, desc: 'Kumtaşı tonlarında dayanıklı saha kaplaması.' },
    { name: 'Fırçalı Nikel', pattern: 'storm', colors: ['#6d747b', '#454c52', '#a6afb6', '#272c30'], metalness: 0.62, roughness: 0.44, desc: 'İnce fırça izleri taşıyan saten nikel.' },
  ],
  mp9: [
    { name: 'Kent Pikselleri', pattern: 'urban_digicam', colors: ['#46515a', '#303840', '#76818b', '#1c2228'], metalness: 0.18, roughness: 0.82, desc: 'Kentsel kullanım için kırık gri dijital desen.' },
    { name: 'Orman Ağı', pattern: 'mil_camo', colors: ['#324234', '#53634a', '#827a52', '#19231d'], metalness: 0.12, roughness: 0.88, desc: 'Çam ve yosun tonlarında mat orman kamuflajı.' },
  ],
  ak47: [
    { name: 'Meşe Dipçik', pattern: 'wood_grain', colors: ['#46352a', '#75533a', '#9e8052', '#241c18'], metalness: 0.1, roughness: 0.88, desc: 'Gerçek ahşap damar dokulu dipçik ve el kundağı, koyu çelik gövde.' },
    { name: 'Kırık Kaya', pattern: 'camo_hex', colors: ['#525653', '#383d39', '#858276', '#202420'], metalness: 0.16, roughness: 0.84, desc: 'Kaya dokulu, düşük görünürlüklü arazi deseni.' },
  ],
  awp: [
    { name: 'Kar Devriyesi', pattern: 'mil_camo', colors: ['#879397', '#5c6c70', '#d2d9d8', '#30393c'], metalness: 0.16, roughness: 0.84, desc: 'Soğuk iklimler için gri ve beyaz saha kamuflajı.' },
    { name: 'Gece Nöbeti', pattern: 'carbon_weave', colors: ['#242a32', '#151a20', '#46515e', '#0b0e12'], metalness: 0.38, roughness: 0.64, desc: 'Parlamayı azaltan koyu karbon dokulu şasi.' },
  ],
};

const FEATURED_EPIC_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'Ejder Nefesi', pattern: 'dragon_scale', colors: ['#281019', '#672330', '#e34e3c', '#e9b85c'], metalness: 0.72, roughness: 0.3, emissive: 0.16, desc: 'Katmanlı kızıl pullar ve ince dövme pirinç çizgiler.' },
    { name: 'Neon Hayalet', pattern: 'neon_pulse', colors: ['#141a2c', '#252d4b', '#50e8ff', '#cf59ff'], metalness: 0.62, roughness: 0.32, emissive: 0.3, desc: 'Koyu alaşım üzerinde seyrek camgöbeği neon izleri.' },
    { name: 'Kobalt Kırığı', pattern: 'crystal_shard', colors: ['#111f31', '#263f5b', '#67c8ff', '#dff5ff'], metalness: 0.7, roughness: 0.28, emissive: 0.22, desc: 'Kobalt seramik sürgü, kırık buz kristali çizgileri ve mat siyah polimer kabza.' },
  ],
  deagle: [
    { name: 'Buz Kristali', pattern: 'ice_facet', colors: ['#243a4b', '#517b91', '#b8f0ff', '#eefcff'], metalness: 0.76, roughness: 0.24, emissive: 0.18, desc: 'Keskin buz yüzeyleri ve soğuk krom yansımaları.' },
    { name: 'Altın Filigran', pattern: 'gold_filagree', colors: ['#211b17', '#705325', '#d2a94e', '#f4dda0'], metalness: 0.86, roughness: 0.23, desc: 'Koyu çelik üzerine ince, el işçiliği altın hatlar.' },
    { name: 'Güneş Lekesi', pattern: 'obsidian_gold', colors: ['#20130e', '#56311d', '#ffb14a', '#ffe5a4'], metalness: 0.82, roughness: 0.25, emissive: 0.24, desc: 'Fırçalı bakır gövde üzerinde ince tutulma halkaları ve koyu ahşap tonlu kabza.' },
  ],
  mp9: [
    { name: 'Magma Damarı', pattern: 'lava_vein', colors: ['#21120f', '#542017', '#f05a27', '#ffbd55'], metalness: 0.68, roughness: 0.3, emissive: 0.3, desc: 'Volkanik taş çatlaklarından süzülen kızgın damarlar.' },
    { name: 'Siber Örgü', pattern: 'cyber_grid', colors: ['#111b27', '#1d3546', '#36d4ca', '#d252e8'], metalness: 0.64, roughness: 0.3, emissive: 0.23, desc: 'Kademeli devre plakası ve ince siberpunk vurgular.' },
    { name: 'Hayalet Devre', pattern: 'circuit_pulse', colors: ['#11191b', '#203632', '#65e0b1', '#d4ffe8'], metalness: 0.62, roughness: 0.34, emissive: 0.22, desc: 'Mat grafit gövde, seyrek nane yeşili devre izleri ve seramik şarjör tabanı.' },
  ],
  ak47: [
    { name: 'Galaksi Haritası', pattern: 'galaxy_swirl', colors: ['#11152b', '#342453', '#766be0', '#f4bb8b'], metalness: 0.62, roughness: 0.32, emissive: 0.2, desc: 'Yumuşak bulutsular ve elde işlenmiş yıldız kümeleri.' },
    { name: 'Karanlık Enerji', pattern: 'dark_energy', colors: ['#101219', '#242236', '#7f52d8', '#44d5df'], metalness: 0.72, roughness: 0.28, emissive: 0.28, desc: 'Obsidyen panellerin arasından görünen mor enerji.' },
    { name: 'Ay Yılanı', pattern: 'dragon_scale', colors: ['#181a22', '#3a3a46', '#b5d6ee', '#d4a86a'], metalness: 0.76, roughness: 0.27, emissive: 0.19, desc: 'Soğuk gümüş pullar, ay taşı yansımaları ve eskitilmiş pirinç bağlantılar.' },
  ],
  awp: [
    { name: 'Kristal Spektrum', pattern: 'crystal_shard', colors: ['#172633', '#385c72', '#7dd9e9', '#e8f8ff'], metalness: 0.72, roughness: 0.26, emissive: 0.16, desc: 'Prizmatik kristal parçalarıyla vurgulanmış nişancı şasisi.' },
    { name: 'Foton Teknolojisi', pattern: 'cyber_grid', colors: ['#151d24', '#28383e', '#b2dc55', '#58d6d4'], metalness: 0.68, roughness: 0.28, emissive: 0.24, desc: 'Fütüristik seramik plakalar ve kontrollü foton hatları.' },
    { name: 'Tutulma Yörüngesi', pattern: 'dark_energy', colors: ['#101421', '#252c42', '#95b4df', '#e6bd7c'], metalness: 0.72, roughness: 0.26, emissive: 0.21, desc: 'Gece mavisi seramik şasi, ince yörünge halkaları ve şampanya renkli optik halkası.' },
  ],
};

const FEATURED_LEGENDARY_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [{ name: 'Kızıl Ejder Mührü', pattern: 'dragon_scale', colors: ['#220d15', '#661927', '#ef493d', '#f0c76d'], metalness: 0.84, roughness: 0.2, emissive: 0.28, geometryMod: 'legend_dragon', desc: 'Kabartma ejder pulları, küçük hareketli omurga ve pirinç pençe kabzalar.' }],
  deagle: [{ name: 'Sıfır Noktası', pattern: 'ice_facet', colors: ['#152637', '#38627a', '#9ceaff', '#e8fbff'], metalness: 0.88, roughness: 0.18, emissive: 0.3, geometryMod: 'legend_crystal', desc: 'Kısa kristal namlu kanatları ve dönen kriyo halkası.' }],
  mp9: [{ name: 'Lav Akortörü', pattern: 'lava_vein', colors: ['#1c0e0b', '#6e2015', '#ff6027', '#ffd46d'], metalness: 0.8, roughness: 0.2, emissive: 0.36, geometryMod: 'legend_lava', desc: 'Kompakt ısı kanatçıkları ve nabız veren seramik çekirdek.' }],
  ak47: [{ name: 'Spektrum Ejderi', pattern: 'gold_filagree', colors: ['#15161e', '#412137', '#e9bd57', '#50dded'], metalness: 0.88, roughness: 0.18, emissive: 0.24, geometryMod: 'legend_neon', desc: 'Altın gravürlü dış hat, çift neon ray ve salınan prizmatik kilit.' }],
  awp: [{ name: 'Nebula Nöbetçisi', pattern: 'galaxy_swirl', colors: ['#101225', '#30214f', '#8276e7', '#e0b5ff'], metalness: 0.86, roughness: 0.18, emissive: 0.28, geometryMod: 'legend_galaxy', desc: 'Optik yuvasında dönen yıldız halkası ve düşük yoğunluklu enerji düğümleri.' }],
};

// 10 Rare themes per weapon = 50 Rare skins total
const RARE_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'Kum Tepesi', pattern: 'sand_dune', colors: ['#cbb995', '#a89068', '#877857', '#2d2f33'], metalness: 0.14, roughness: 0.86, desc: 'Mat bej ve haki sprey boya kaplaması.' },
    { name: 'Çelik Gri', pattern: 'storm', colors: ['#4a535e', '#323842', '#6e7b8a', '#1d2228'], metalness: 0.56, roughness: 0.52, desc: 'Fırçalanmış sanayi çeliği sürgü.' },
    { name: 'Zeytin Kamuflaj', pattern: 'urban_digicam', colors: ['#525c42', '#3a422f', '#727d5a', '#24291e'], metalness: 0.18, roughness: 0.82, desc: 'Dijital zeytin yeşili arazi deseni.' },
    { name: 'Gece Devriyesi', pattern: 'camo_hex', colors: ['#1f2937', '#111827', '#3b516e', '#0c1118'], metalness: 0.42, roughness: 0.62, desc: 'Koyu lacivert altıgen taktik ağ.' },
    { name: 'Paslı Demir', pattern: 'mudder', colors: ['#5c4e46', '#7a452e', '#3c3531', '#25211f'], metalness: 0.48, roughness: 0.68, desc: 'Aşınmış oksit ve ham demir yüzey.' },
    { name: 'Kireç Taşı', pattern: 'sand_dune', colors: ['#d8d1c1', '#b4ac9b', '#878175', '#343330'], metalness: 0.12, roughness: 0.88, desc: 'Soluk kireç ve çöl tozu katmanı.' },
    { name: 'Kuzey Sisi', pattern: 'storm', colors: ['#697e8c', '#45545e', '#92a8b8', '#222a30'], metalness: 0.44, roughness: 0.58, desc: 'Mat kuzey grisi ve buz mavisi tonlar.' },
    { name: 'Bozkır Ağı', pattern: 'safari_mesh', colors: ['#7d745a', '#9c9273', '#c4b897', '#3d392d'], metalness: 0.16, roughness: 0.85, desc: 'Bozkır tonlarında tel örgü şablonu.' },
    { name: 'Kömür Mat', pattern: 'carbon_weave', colors: ['#26292e', '#1a1c20', '#3d424a', '#111316'], metalness: 0.45, roughness: 0.54, desc: 'İnce dokulu mat karbon polimer.' },
    { name: 'Uyarı Çizgisi', pattern: 'hazard_stripe', colors: ['#2d3138', '#424750', '#d98c2b', '#17191d'], metalness: 0.38, roughness: 0.60, desc: 'Siyah gövde üzerinde endüstriyel şerit.' },
  ],
  deagle: [
    { name: 'Çamurlu', pattern: 'mudder', colors: ['#6d7275', '#556042', '#5c4936', '#2c2f31'], metalness: 0.38, roughness: 0.72, desc: 'Endüstriyel gri üzerine çamur kamuflajı.' },
    { name: 'Kum Fırtınası', pattern: 'sand_dune', colors: ['#c2a77d', '#9e8259', '#6e5a3e', '#2a2520'], metalness: 0.24, roughness: 0.78, desc: 'Aşınmış çöl bronzu ve kum deseni.' },
    { name: 'Kaya Zırh', pattern: 'urban_digicam', colors: ['#585d63', '#3b3f44', '#7e848c', '#202326'], metalness: 0.52, roughness: 0.58, desc: 'Beton ve kaya grisi dijital kamuflaj.' },
    { name: 'Tundra Çizgisi', pattern: 'safari_mesh', colors: ['#8e9699', '#6a7275', '#bfc7c9', '#313638'], metalness: 0.32, roughness: 0.72, desc: 'Soğuk taş grisi tel örgü kaplama.' },
    { name: 'Bakır Oksit', pattern: 'damascus', colors: ['#6b4b3e', '#453129', '#a67458', '#231915'], metalness: 0.68, roughness: 0.42, desc: 'İşlenmiş koyu bakır dalga dokusu.' },
    { name: 'Asfalt Mat', pattern: 'storm', colors: ['#353a40', '#24272b', '#545c66', '#16181c'], metalness: 0.48, roughness: 0.56, desc: 'Koyu asfalt ve füme sürgü kaplaması.' },
    { name: 'Çöl Ağı', pattern: 'safari_mesh', colors: ['#948668', '#73674d', '#cfc19f', '#3d3629'], metalness: 0.22, roughness: 0.80, desc: 'Kuru çöl tonlarında şablon boya.' },
    { name: 'Bataklık', pattern: 'mudder', colors: ['#4a5240', '#333b2b', '#6b664b', '#1f241b'], metalness: 0.28, roughness: 0.78, desc: 'Koyu yosun ve çamur lekeli gövde.' },
    { name: 'Nikel Fırça', pattern: 'storm', colors: ['#9ea6b0', '#707780', '#c7cfd9', '#33383d'], metalness: 0.84, roughness: 0.34, desc: 'Yarı parlak fırçalanmış nikel alaşım.' },
    { name: 'İz Sürücü', pattern: 'camo_hex', colors: ['#424c3e', '#2c3329', '#687562', '#1a1e18'], metalness: 0.34, roughness: 0.68, desc: 'Haki altıgen mikro-petek dokusu.' },
  ],
  mp9: [
    { name: 'Fırtına', pattern: 'storm', colors: ['#4a6278', '#3e5366', '#323a44', '#262c33'], metalness: 0.44, roughness: 0.68, desc: 'Fırtına mavisi ve metalik koyu gri.' },
    { name: 'Kum Kalkanı', pattern: 'sand_dune', colors: ['#bfa782', '#998260', '#736146', '#2b2620'], metalness: 0.20, roughness: 0.82, desc: 'Açık çöl rengi taktik polimer.' },
    { name: 'Şehir Gözcüsü', pattern: 'urban_digicam', colors: ['#4e5661', '#313740', '#75808f', '#1c2026'], metalness: 0.38, roughness: 0.64, desc: 'Gri-mavi kentsel dijital kamuflaj.' },
    { name: 'Karbon Petek', pattern: 'camo_hex', colors: ['#2b3038', '#1b1f24', '#46505e', '#111418'], metalness: 0.46, roughness: 0.56, desc: 'Koyu grafit altıgen zırh deseni.' },
    { name: 'Savana', pattern: 'safari_mesh', colors: ['#7b7d58', '#5e6142', '#b8b68c', '#323424'], metalness: 0.18, roughness: 0.82, desc: 'Mat savana yeşili tel örgü.' },
    { name: 'Kızıl Toprak', pattern: 'mudder', colors: ['#6e4637', '#4a2e23', '#8c624d', '#261814'], metalness: 0.26, roughness: 0.78, desc: 'Kızıl kil ve koyu kahve kamuflaj.' },
    { name: 'Turuncu İşaret', pattern: 'hazard_stripe', colors: ['#2d333b', '#1e2228', '#e67825', '#13161a'], metalness: 0.42, roughness: 0.58, desc: 'Siyah gövdede güvenlik turuncusu şerit.' },
    { name: 'Buzul Mat', pattern: 'storm', colors: ['#7d909e', '#586773', '#a9bac7', '#2b333a'], metalness: 0.40, roughness: 0.62, desc: 'Soğuk mat çelik mavi kaplama.' },
    { name: 'Kargo Grisi', pattern: 'carbon_weave', colors: ['#42474d', '#2b2f33', '#616870', '#1a1d20'], metalness: 0.48, roughness: 0.54, desc: 'Konteyner çeliği esintili mat yüzey.' },
    { name: 'Orman Hattı', pattern: 'mudder', colors: ['#3b4d38', '#263324', '#586e4f', '#182117'], metalness: 0.20, roughness: 0.84, desc: 'Koyu çam yeşili arazi dokusu.' },
  ],
  ak47: [
    { name: 'Safari Ağı', pattern: 'safari_mesh', colors: ['#6e7556', '#8d8b66', '#b8ad88', '#3f2d21'], metalness: 0.18, roughness: 0.84, desc: 'Tel örgü şablonlu mat yeşil/bej kaplama.' },
    { name: 'Çöl Kamuflajı', pattern: 'sand_dune', colors: ['#bfa680', '#967e5b', '#69563c', '#3d2c1e'], metalness: 0.20, roughness: 0.82, desc: 'Kuru çöl kumu tonlarında sprey boya.' },
    { name: 'Demir Döküm', pattern: 'storm', colors: ['#434952', '#2c3036', '#67707d', '#1d2024'], metalness: 0.62, roughness: 0.48, desc: 'Ağır sanayi çeliği ve koyu dipçik.' },
    { name: 'Taktik Dijital', pattern: 'urban_digicam', colors: ['#4d544c', '#323832', '#717a6e', '#1e221e'], metalness: 0.28, roughness: 0.72, desc: 'Kül yeşili piksel kamuflaj deseni.' },
    { name: 'Haki Müfreze', pattern: 'mudder', colors: ['#5f6348', '#434732', '#827c5c', '#26291d'], metalness: 0.22, roughness: 0.79, desc: 'Sahra yeşili ve toprak lekeli gövde.' },
    { name: 'Bozdemir', pattern: 'damascus', colors: ['#52565c', '#35383d', '#79808a', '#212326'], metalness: 0.64, roughness: 0.45, desc: 'Koyu Şam çeliği katmanlı gövde.' },
    { name: 'Karbon Dipçik', pattern: 'carbon_weave', colors: ['#292d33', '#191c20', '#454c56', '#111316'], metalness: 0.50, roughness: 0.52, desc: 'Örgü karbon el kundağı ve gövde.' },
    { name: 'Paslı Namlu', pattern: 'mudder', colors: ['#695448', '#47362d', '#8c5539', '#291f1a'], metalness: 0.44, roughness: 0.66, desc: 'Yıpranmış çöl karakolu demiri.' },
    { name: 'Kaya Örgü', pattern: 'camo_hex', colors: ['#484d52', '#2f3338', '#6a727a', '#1c1f22'], metalness: 0.40, roughness: 0.60, desc: 'Taş grisi mikro altıgen kaplama.' },
    { name: 'Kum Şeridi', pattern: 'hazard_stripe', colors: ['#47433c', '#2e2b26', '#cfa052', '#1c1a17'], metalness: 0.34, roughness: 0.64, desc: 'Toprak tonlarında taktik şerit deseni.' },
  ],
  awp: [
    { name: 'Safari Ağı', pattern: 'safari_mesh', colors: ['#636b4c', '#7c815c', '#c8be93', '#495036'], metalness: 0.16, roughness: 0.86, desc: 'Dürbün dahil haki/bej tel örgü dokusu.' },
    { name: 'Çöl Gözcüsü', pattern: 'sand_dune', colors: ['#c4ae86', '#9e8964', '#756345', '#362e22'], metalness: 0.16, roughness: 0.84, desc: 'Uzun menzil çöl kamuflaj kaplaması.' },
    { name: 'Kutup Mat', pattern: 'storm', colors: ['#8fa1ad', '#62737d', '#bfd0db', '#2c353b'], metalness: 0.36, roughness: 0.64, desc: 'Buzlu gri ve beyaz kış gövdesi.' },
    { name: 'Kaya Pusu', pattern: 'urban_digicam', colors: ['#595b54', '#3d3f39', '#7f8278', '#222420'], metalness: 0.24, roughness: 0.78, desc: 'Kayalık arazi için dijital pusu deseni.' },
    { name: 'Bataklık Ağı', pattern: 'mudder', colors: ['#46523b', '#2e3826', '#69704c', '#1c2217'], metalness: 0.20, roughness: 0.82, desc: 'Koyu bataklık yeşili mat gövde.' },
    { name: 'Karbon Nişancı', pattern: 'carbon_weave', colors: ['#282c32', '#191c20', '#444b54', '#101215'], metalness: 0.48, roughness: 0.54, desc: 'Siyah karbon fiber keskin nişancı şasisi.' },
    { name: 'Füme Çelik', pattern: 'damascus', colors: ['#495159', '#2f353b', '#6d7885', '#1d2126'], metalness: 0.62, roughness: 0.46, desc: 'Füme dalga desenli ağır namlu.' },
    { name: 'Kızıl Kum', pattern: 'sand_dune', colors: ['#a66d4f', '#7d4d35', '#cfa082', '#382218'], metalness: 0.20, roughness: 0.80, desc: 'Kızıl kanyon kumtaşı kaplaması.' },
    { name: 'Petek Kamuflaj', pattern: 'camo_hex', colors: ['#3c473e', '#272f29', '#5a695c', '#181d19'], metalness: 0.28, roughness: 0.72, desc: 'Koyu yeşil altıgen kamuflaj ağı.' },
    { name: 'Sınır Şeridi', pattern: 'hazard_stripe', colors: ['#32373d', '#212529', '#d69c38', '#14171a'], metalness: 0.36, roughness: 0.62, desc: 'Sektör şeritli taktiksel şasi.' },
  ],
};

// 5 Super Rare themes per weapon = 25 Super Rare skins total
const SUPER_RARE_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'Kobalt Fırtına', pattern: 'anodized_fade', colors: ['#18325e', '#2658ab', '#5ca4ff', '#101b30'], metalness: 0.68, roughness: 0.36, desc: 'Eloksallı koyu kobalt mavi geçiş.' },
    { name: 'Kaplan Pençesi', pattern: 'tiger_claw', colors: ['#292b30', '#484d57', '#ff8c2b', '#141619'], metalness: 0.48, roughness: 0.46, desc: 'Grafit sürgü üzerinde keskin turuncu çizgiler.' },
    { name: 'Şam Çeliği', pattern: 'damascus', colors: ['#7d8791', '#464e57', '#c4d0db', '#23282e'], metalness: 0.82, roughness: 0.28, desc: 'Katmanlı yüksek karbon Şam çeliği.' },
    { name: 'Devre İzi', pattern: 'circuit_pulse', colors: ['#182633', '#0e1720', '#2cd4ff', '#090f14'], metalness: 0.54, roughness: 0.42, emissive: 0.22, desc: 'Mikro devre hatlı camgöbeği kaplama.' },
    { name: 'Kızıl Şerit', pattern: 'hazard_stripe', colors: ['#22252b', '#16181c', '#e03e36', '#0e1012'], metalness: 0.56, roughness: 0.44, desc: 'Koyu antrasit gövdede keskin kızıl şerit.' },
  ],
  deagle: [
    { name: 'Kobalt Parıltı', pattern: 'anodized_fade', colors: ['#1a3566', '#2e63bd', '#72b8ff', '#121e36'], metalness: 0.78, roughness: 0.28, desc: 'Parlak eloksallı safir namlu.' },
    { name: 'Krom Kaplan', pattern: 'tiger_claw', colors: ['#8c96a3', '#49525c', '#e6edf5', '#21262b'], metalness: 0.86, roughness: 0.24, desc: 'Çizgili titanyum ve parlak krom kaplama.' },
    { name: 'Kraliyet Şam', pattern: 'damascus', colors: ['#8a7c5e', '#4d4433', '#d6c194', '#262118'], metalness: 0.80, roughness: 0.30, desc: 'Bronz vurgulu dövme Şam çeliği.' },
    { name: 'Siber Nabız', pattern: 'circuit_pulse', colors: ['#1d202e', '#10121c', '#9966ff', '#090a10'], metalness: 0.62, roughness: 0.38, emissive: 0.26, desc: 'Mor fiber devre izli ağır tabanca.' },
    { name: 'Kızıl Çelik', pattern: 'hazard_stripe', colors: ['#33373d', '#1c1f24', '#eb443b', '#121417'], metalness: 0.68, roughness: 0.36, desc: 'Ağır çelik sürgüde kırmızı taktik çizgi.' },
  ],
  mp9: [
    { name: 'Buz Çizgisi', pattern: 'tiger_claw', colors: ['#1e3547', '#132330', '#5ed4ff', '#0b151c'], metalness: 0.52, roughness: 0.44, desc: 'Buz mavisi keskin yırtık deseni.' },
    { name: 'Eloksal Mor', pattern: 'anodized_fade', colors: ['#2b1e4a', '#4f358c', '#9c78ff', '#161026'], metalness: 0.66, roughness: 0.36, desc: 'Metalik ametist geçişli gövde.' },
    { name: 'Taktik Devre', pattern: 'circuit_pulse', colors: ['#1b2824', '#101815', '#34eb9b', '#0a0f0d'], metalness: 0.50, roughness: 0.44, emissive: 0.20, desc: 'Zümrüt devre izli hafif makineli.' },
    { name: 'Titanyum Ağ', pattern: 'damascus', colors: ['#66717d', '#3e464f', '#aebbc7', '#1f2429'], metalness: 0.78, roughness: 0.32, desc: 'Titanyum alaşımlı dalgalı gövde.' },
    { name: 'Amber İhtar', pattern: 'hazard_stripe', colors: ['#282c30', '#181b1e', '#ff9d2e', '#101214'], metalness: 0.52, roughness: 0.46, desc: 'Sert mat gövdede amber uyarı şeridi.' },
  ],
  ak47: [
    { name: 'Kuzey Kaplanı', pattern: 'tiger_claw', colors: ['#2c343d', '#1a2026', '#69b8eb', '#11151a'], metalness: 0.56, roughness: 0.42, desc: 'Çelik mavi kaplan pençesi deseni.' },
    { name: 'Bordo Eloksal', pattern: 'anodized_fade', colors: ['#4a1820', '#852836', '#d64b5c', '#210c10'], metalness: 0.70, roughness: 0.34, desc: 'Koyu bordo metalik eloksal gövde.' },
    { name: 'Siber Matris', pattern: 'circuit_pulse', colors: ['#1a2433', '#0e141c', '#4fa8ff', '#080c12'], metalness: 0.58, roughness: 0.40, emissive: 0.22, desc: 'Mavi matris devre hatlı tüfek.' },
    { name: 'İskandinav Şam', pattern: 'damascus', colors: ['#6c7680', '#3d444a', '#c2ced9', '#21262b'], metalness: 0.84, roughness: 0.28, desc: 'Gümüş Şam çeliği gövde ve şarjör.' },
    { name: 'Altın Şerit', pattern: 'hazard_stripe', colors: ['#24272c', '#16181c', '#ebb33b', '#0d0f12'], metalness: 0.62, roughness: 0.40, desc: 'Antrasit gövdede pirinç altın şerit.' },
  ],
  awp: [
    { name: 'Kutup Pençesi', pattern: 'tiger_claw', colors: ['#273440', '#161e26', '#82d7ff', '#0d1217'], metalness: 0.54, roughness: 0.44, desc: 'Buz mavisi keskin çizgili şasi.' },
    { name: 'Ametist Gövde', pattern: 'anodized_fade', colors: ['#2e1d4f', '#573794', '#a885ff', '#160e26'], metalness: 0.66, roughness: 0.36, desc: 'Derin mor eloksallı keskin nişancı gövdesi.' },
    { name: 'Optik Devre', pattern: 'circuit_pulse', colors: ['#18242e', '#0d141a', '#3cd4ff', '#080c10'], metalness: 0.56, roughness: 0.40, emissive: 0.24, desc: 'Dürbün ve gövdede mavi optik hatlar.' },
    { name: 'Ay Işığı Şam', pattern: 'damascus', colors: ['#727d8a', '#424952', '#c8d6e6', '#21262b'], metalness: 0.84, roughness: 0.28, desc: 'Parlak Şam çeliği namlu ve kasa.' },
    { name: 'Nükleer Şerit', pattern: 'hazard_stripe', colors: ['#262a2e', '#17191c', '#f5a623', '#0e1012'], metalness: 0.56, roughness: 0.44, desc: 'Endüstriyel turuncu şeritli şasi.' },
  ],
};

// 12 Epic skins total (glock18: 2, deagle: 2, mp9: 2, ak47: 3, awp: 3)
const EPIC_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'İyon Fırtınası', pattern: 'plasma_core', colors: ['#122b4a', '#1b5fa8', '#5ee2ff', '#0a1424'], metalness: 0.72, roughness: 0.28, emissive: 0.40, desc: 'Yüksek enerjili iyon çekirdek desenli sürgü.' },
    { name: 'Kızıl Şahin', pattern: 'tiger_claw', colors: ['#2b1318', '#5e1a24', '#ff5442', '#170a0d'], metalness: 0.66, roughness: 0.32, emissive: 0.25, desc: 'Metalik yakut pençe desenli gövde.' },
  ],
  deagle: [
    { name: 'Mor Ötesi Nabız', pattern: 'plasma_core', colors: ['#22134a', '#5524b8', '#c46bff', '#110a24'], metalness: 0.78, roughness: 0.26, emissive: 0.42, desc: 'Mor ötesi enerji damarlı krom gövde.' },
    { name: 'Alev Şerit', pattern: 'anodized_fade', colors: ['#4a1b0e', '#b53f16', '#ffb43b', '#1c0b07'], metalness: 0.80, roughness: 0.24, emissive: 0.28, desc: 'Kızgın alev geçişli eloksal namlu.' },
  ],
  mp9: [
    { name: 'Süpernova', pattern: 'plasma_core', colors: ['#181c45', '#3e38ab', '#5ee8ff', '#0b0e24'], metalness: 0.72, roughness: 0.28, emissive: 0.38, desc: 'Kozmik mavi-mor plazma dalgaları.' },
    { name: 'Zehirli Hat', pattern: 'circuit_pulse', colors: ['#10261b', '#1a422b', '#4dff88', '#09140e'], metalness: 0.64, roughness: 0.34, emissive: 0.36, desc: 'Canlı zümrüt devre izli taktik SMG.' },
  ],
  ak47: [
    { name: 'Gece Vardiyası', pattern: 'circuit_pulse', colors: ['#141a2b', '#223154', '#5ca4ff', '#090d17'], metalness: 0.68, roughness: 0.32, emissive: 0.38, desc: 'Parlayan taktik mavi şemalı kasa.' },
    { name: 'Volkanik Akım', pattern: 'plasma_core', colors: ['#2e100d', '#7d2216', '#ff6e2b', '#170806'], metalness: 0.70, roughness: 0.30, emissive: 0.42, desc: 'Magma damarlı koyu volkanik gövde.' },
    { name: 'Zümrüt Örgü', pattern: 'camo_hex', colors: ['#102922', '#1c4d3e', '#45f0b6', '#0a1713'], metalness: 0.66, roughness: 0.32, emissive: 0.30, desc: 'Metalik zümrüt altıgen zırh dokusu.' },
  ],
  awp: [
    { name: 'Andromeda', pattern: 'plasma_core', colors: ['#18143b', '#452b9e', '#6ee7ff', '#0c0a1f'], metalness: 0.74, roughness: 0.28, emissive: 0.42, desc: 'Derin uzay moru ve yıldız tozu şasi.' },
    { name: 'Kızıl Mercek', pattern: 'circuit_pulse', colors: ['#2b1116', '#5c1922', '#ff4757', '#14080b'], metalness: 0.70, roughness: 0.30, emissive: 0.36, desc: 'Kızıl lazer kalibrasyon hatlı gövde.' },
    { name: 'Altın Şafak', pattern: 'anodized_fade', colors: ['#3d2a12', '#8f5f1e', '#ffd466', '#1c1308'], metalness: 0.82, roughness: 0.24, emissive: 0.26, desc: 'Eloksallı kehribar ve altın namlu geçişi.' },
  ],
};

// 6 Legendary skins total (glock18: 1, deagle: 1, mp9: 1, ak47: 2, awp: 1)
const LEGENDARY_THEMES: Record<WeaponId, ThemeSeed[]> = {
  glock18: [
    { name: 'Yakut Ejder', pattern: 'obsidian_gold', colors: ['#380910', '#8f1120', '#ff3b4e', '#ffd166'], metalness: 0.82, roughness: 0.22, emissive: 0.46, geometryMod: 'legend_dragon', desc: 'Koyu yakut zemin üzerinde altın işlemeli ejder.' },
  ],
  deagle: [
    { name: 'Kraliyet Altını', pattern: 'obsidian_gold', colors: ['#292214', '#7a5c22', '#ffd859', '#fff0b3'], metalness: 0.90, roughness: 0.18, emissive: 0.36, geometryMod: 'legend_gold', desc: 'Altın kaplama ve koyu obsidyen gravür.' },
  ],
  mp9: [
    { name: 'Magma Çekirdeği', pattern: 'plasma_core', colors: ['#290c08', '#8c2210', '#ff5b1f', '#ffd257'], metalness: 0.76, roughness: 0.24, emissive: 0.52, geometryMod: 'legend_lava', desc: 'Erimiş magma hatlı yüksek yoğunluklu gövde.' },
  ],
  ak47: [
    { name: 'Kızıl Anka', pattern: 'obsidian_gold', colors: ['#2b0b0f', '#9e1922', '#ff4f28', '#ffcf5c'], metalness: 0.82, roughness: 0.22, emissive: 0.50, geometryMod: 'legend_neon', desc: 'Kızıl alev kanatları ve altın işlemeli kasa.' },
    { name: 'Buzul İmparator', pattern: 'anodized_fade', colors: ['#0e253d', '#1c5ea8', '#7ae4ff', '#e0f7ff'], metalness: 0.84, roughness: 0.20, emissive: 0.44, geometryMod: 'legend_crystal', desc: 'Kristal mavi eloksal ve buz beyazı gravür.' },
  ],
  awp: [
    { name: 'Güneş Tutulması', pattern: 'obsidian_gold', colors: ['#14121d', '#3b2459', '#ff8c2b', '#ffe073'], metalness: 0.86, roughness: 0.20, emissive: 0.48, geometryMod: 'legend_galaxy', desc: 'Gölge moru gövde üzerinde tutulma altını.' },
  ],
};

// 3 Mythic skins total (deagle: 1, ak47: 1, awp: 1) — each includes custom 3D geometry!
const MYTHIC_SKINS: SkinDefinition[] = [
  {
    id: 'ak47_mythic_reactor',
    weapon: 'ak47',
    name: 'İfrit Reaktörü',
    rarity: 'mythic',
    caseId: 'vanguard',
    pattern: 'plasma_core',
    colors: ['#1e0d0d', '#6e1912', '#ff6224', '#ffb84d'],
    metalness: 0.84,
    roughness: 0.22,
    emissive: 0.65,
    seed: 9101,
    geometryMod: 'mythic_reactor',
    description: '3B ısı kanatçıkları ve parlayan plazma gaz tüpü reaktörü.',
  },
  {
    id: 'awp_mythic_prism',
    weapon: 'awp',
    name: 'Kutup Prizması',
    rarity: 'mythic',
    caseId: 'sandstorm',
    pattern: 'anodized_fade',
    colors: ['#0c1c2e', '#1a4c7a', '#63e6ff', '#d4f6ff'],
    metalness: 0.86,
    roughness: 0.20,
    emissive: 0.62,
    seed: 9102,
    geometryMod: 'mythic_prism',
    description: '3B kristal namlu zırhı ve dönen kriyo çekirdek prizması.',
  },
  {
    id: 'deagle_mythic_spear',
    weapon: 'deagle',
    name: 'Güneş Mızrağı',
    rarity: 'mythic',
    caseId: 'sandstorm',
    pattern: 'obsidian_gold',
    colors: ['#1f1812', '#6b4718', '#ff9e2c', '#ffe685'],
    metalness: 0.90,
    roughness: 0.18,
    emissive: 0.58,
    seed: 9103,
    geometryMod: 'mythic_spear',
    description: '3B namlu kompansatörü ve parlayan güneş trityum kanatçıkları.',
  },
];

// Two Mystery skins — each with a distinct custom 3D silhouette and animation.
const ELITE_SKINS: SkinDefinition[] = [
  {
    id: 'ak47_elite_sovereign',
    weapon: 'ak47',
    name: 'Hükümdar Protokolü',
    rarity: 'elite',
    caseId: 'vanguard',
    pattern: 'obsidian_gold',
    colors: ['#121318', '#38151d', '#ffd452', '#ff4733'],
    metalness: 0.92,
    roughness: 0.16,
    emissive: 0.72,
    seed: 9999,
    geometryMod: 'elite_sovereign',
    description: '3B altın dış iskelet, namlu kanatları ve dönen jiroskopik çekirdek.',
  },
  {
    id: 'awp_elite_abyss',
    weapon: 'awp',
    name: 'Abyssal Protokolü',
    rarity: 'elite',
    caseId: 'sandstorm',
    pattern: 'dark_energy',
    colors: ['#090f1d', '#1e3152', '#64dce8', '#d9f7ff'],
    metalness: 0.94,
    roughness: 0.14,
    emissive: 0.68,
    seed: 10001,
    geometryMod: 'elite_abyss',
    description: '3B kristal optik kelepçeleri, dönen derinlik halkası ve parlayan seramik raylar.',
  },
];

function buildCatalog(): SkinDefinition[] {
  const list: SkinDefinition[] = [];
  const weapons: WeaponId[] = ['glock18', 'deagle', 'mp9', 'ak47', 'awp'];

  let seq = 100;
  const addThemes = (
    table: Record<WeaponId, ThemeSeed[]>,
    rarity: CollectibleRarity,
    prefix: string
  ) => {
    for (const weapon of weapons) {
      table[weapon].forEach((t, idx) => {
        const caseId = (idx + weapons.indexOf(weapon)) % 2 === 0 ? 'vanguard' : 'sandstorm';
        list.push({
          id: `${weapon}_${prefix}_${String(idx + 1).padStart(2, '0')}`,
          weapon,
          name: t.name,
          rarity,
          caseId,
          pattern: t.pattern,
          colors: t.colors,
          metalness: t.metalness,
          roughness: t.roughness,
          emissive: t.emissive,
          geometryMod: t.geometryMod,
          seed: seq++ * 37 + idx * 13,
          description: t.desc,
        });
      });
    }
  };

  addThemes(COMMON_THEMES, 'common', 'com');          // 10 new field-grade skins
  addThemes(RARE_THEMES, 'rare', 'rare');             // 50
  addThemes(SUPER_RARE_THEMES, 'super_rare', 'sr');  // 25
  addThemes(EPIC_THEMES, 'epic', 'epic');            // 12
  addThemes(FEATURED_EPIC_THEMES, 'epic', 'epicx');   // 15 distinct featured themes
  addThemes(LEGENDARY_THEMES, 'legendary', 'leg');   // 6
  addThemes(FEATURED_LEGENDARY_THEMES, 'legendary', 'legx'); // 5 animated finish sets
  list.push(...MYTHIC_SKINS);                        // 3
  list.push(...ELITE_SKINS);                         // 2
  return list;
}

export const SKIN_CATALOG: ReadonlyArray<SkinDefinition> = buildCatalog();

export const SKIN_MAP = new Map<string, SkinDefinition>(
  SKIN_CATALOG.map(s => [s.id, s])
);

export function getSkinDef(id: string): SkinDefinition | undefined {
  return SKIN_MAP.get(id);
}

/** Every Epic+ skin gets a real cosmetic 3D treatment, even when its catalog
 * entry predates the geometry-mod system. Explicit bespoke mods always win. */
export function getSkinGeometryMod(id: string): GeometryModId | undefined {
  const skin = getSkinDef(id);
  if (!skin) return undefined;
  if (skin.geometryMod) return skin.geometryMod;
  return RARITIES[skin.rarity].order >= RARITIES.epic.order ? 'epic_machined' : undefined;
}

export function getWeaponSkins(weapon: WeaponId): SkinDefinition[] {
  return SKIN_CATALOG
    .filter(s => s.weapon === weapon)
    .sort((a, b) => RARITIES[a.rarity].order - RARITIES[b.rarity].order);
}

export function getRarityCounts(): Record<CollectibleRarity, number> {
  const counts: Record<CollectibleRarity, number> = {
    common: 0, rare: 0, super_rare: 0, epic: 0, legendary: 0, mythic: 0, elite: 0,
  };
  for (const skin of SKIN_CATALOG) counts[skin.rarity]++;
  return counts;
}
