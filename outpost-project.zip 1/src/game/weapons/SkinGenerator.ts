import * as THREE from 'three';
import { getSkinDef, type PatternStyle, type SkinDefinition } from '../progression/skinCatalog';
import type { SkinVariant, WeaponId } from '../types';

export interface WeaponMaterialSet {
  body: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  furniture: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  scope?: THREE.MeshStandardMaterial;
  swatchUrl: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, srgb = true, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addSpraySpeckle(
  ctx: CanvasRenderingContext2D,
  size: number,
  rand: () => number,
  count: number,
  color: string,
  alphaMax: number,
  maxRadius = 2.0
): void {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = rand() * alphaMax;
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * maxRadius;
    ctx.fillRect(x, y, r, r);
  }
  ctx.restore();
}

function addEdgeWear(
  ctx: CanvasRenderingContext2D,
  size: number,
  rand: () => number,
  wearColor: string,
  scratches = 140
): void {
  ctx.save();
  ctx.strokeStyle = wearColor;
  for (let i = 0; i < scratches; i++) {
    ctx.globalAlpha = 0.1 + rand() * 0.26;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    const nearEdge = rand() < 0.62;
    let x = rand() * size;
    let y = rand() * size;
    if (nearEdge) {
      if (rand() < 0.5) x = rand() < 0.5 ? rand() * 28 : size - rand() * 28;
      else y = rand() < 0.5 ? rand() * 28 : size - rand() * 28;
    }
    const len = 4 + rand() * 22;
    const ang = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function createRoughnessMap(size: number, baseGray: number, variance: number, seed: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseGray},${baseGray},${baseGray})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3600; i++) {
    const v = Math.max(20, Math.min(250, Math.round(baseGray + (rand() - 0.5) * variance)));
    ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    const r = 1 + rand() * 5;
    ctx.fillRect(rand() * size, rand() * size, r, r);
  }
  return toTexture(c, false, 1);
}

function createWoodTexture(base: string, grain: string, dark: string, seed: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.14) * 0.5 + 0.5;
    ctx.fillStyle = rand() > 0.45 ? grain : dark;
    ctx.globalAlpha = 0.08 + wave * 0.18 + rand() * 0.08;
    ctx.fillRect(0, y, size, 1 + rand() * 2);
  }
  ctx.globalAlpha = 1;
  return toTexture(c, true, 1);
}

function paintPattern(
  ctx: CanvasRenderingContext2D,
  size: number,
  pattern: PatternStyle,
  colors: readonly [string, string, string, string],
  seed: number
): void {
  const rand = mulberry32(seed);
  const [c0, c1, c2, c3] = colors;

  // Base gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.55, c1);
  grad.addColorStop(1, c0);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  switch (pattern) {
    case 'sand_dune': {
      for (let i = 0; i < 26; i++) {
        const x = rand() * size, y = rand() * size, r = 50 + rand() * 110;
        const rg = ctx.createRadialGradient(x, y, 6, x, y, r);
        rg.addColorStop(0, i % 2 === 0 ? c2 : c1);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      addSpraySpeckle(ctx, size, rand, 3200, c3, 0.18, 1.8);
      addEdgeWear(ctx, size, rand, '#2d2f33', 140);
      break;
    }

    case 'mudder': {
      const blotch = (color: string, count: number, minR: number, maxR: number) => {
        ctx.fillStyle = color;
        for (let i = 0; i < count; i++) {
          ctx.globalAlpha = 0.65 + rand() * 0.25;
          const cx = rand() * size, cy = rand() * size;
          const lobes = 5 + Math.floor(rand() * 4);
          const baseR = minR + rand() * (maxR - minR);
          ctx.beginPath();
          for (let k = 0; k <= lobes; k++) {
            const ang = (k / lobes) * Math.PI * 2;
            const rr = baseR * (0.6 + rand() * 0.6);
            const px = cx + Math.cos(ang) * rr;
            const py = cy + Math.sin(ang) * rr * (0.7 + rand() * 0.5);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
      };
      blotch(c1, 20, 18, 48);
      blotch(c2, 18, 14, 40);
      blotch(c3, 10, 10, 26);
      ctx.globalAlpha = 1;
      addEdgeWear(ctx, size, rand, '#b8bec4', 130);
      break;
    }

    case 'storm': {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? c2 : c1;
        ctx.globalAlpha = 0.2;
        ctx.fillRect(0, (i / 12) * size, size, 12 + rand() * 24);
      }
      ctx.globalAlpha = 1;
      addSpraySpeckle(ctx, size, rand, 3600, c2, 0.14, 1.3);
      addEdgeWear(ctx, size, rand, '#8fa0b0', 95);
      break;
    }

    case 'safari_mesh': {
      for (let i = 0; i < 20; i++) {
        const x = rand() * size, y = rand() * size, r = 45 + rand() * 95;
        const rg = ctx.createRadialGradient(x, y, 6, x, y, r);
        rg.addColorStop(0, i % 2 === 0 ? c1 : c2);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = c3;
      const cell = 20;
      ctx.lineWidth = 3.2;
      for (let i = -size; i < size * 2; i += cell) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i + size, 0); ctx.lineTo(i, size); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      addEdgeWear(ctx, size, rand, '#26282a', 110);
      break;
    }

    case 'camo_hex': {
      const r = 18;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      ctx.lineWidth = 1.6;
      for (let row = -1; row < size / (dy * 0.5) + 2; row++) {
        for (let col = -1; col < size / dx + 2; col++) {
          const cx = col * dx;
          const cy = row * (dy * 0.5) + (col % 2 ? dy * 0.25 : 0);
          ctx.fillStyle = rand() > 0.65 ? c2 : rand() > 0.35 ? c1 : c0;
          ctx.globalAlpha = 0.25 + rand() * 0.45;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = cx + Math.cos(a) * (r * 0.88);
            const py = cy + Math.sin(a) * (r * 0.88);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = c3;
          ctx.globalAlpha = 0.45;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'urban_digicam': {
      const step = 12;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          const pick = rand();
          if (pick < 0.28) ctx.fillStyle = c1;
          else if (pick < 0.52) ctx.fillStyle = c2;
          else if (pick < 0.64) ctx.fillStyle = c3;
          else continue;
          ctx.globalAlpha = 0.72;
          ctx.fillRect(x, y, step * (1 + Math.floor(rand() * 2.5)), step);
        }
      }
      ctx.globalAlpha = 1;
      addEdgeWear(ctx, size, rand, '#ffffff', 45);
      break;
    }

    case 'hazard_stripe': {
      ctx.save();
      ctx.fillStyle = c2;
      for (let i = -size; i < size * 2; i += 36) {
        ctx.globalAlpha = i % 72 === 0 ? 0.92 : 0.3;
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 16, 0);
        ctx.lineTo(i - size * 0.5 + 16, size);
        ctx.lineTo(i - size * 0.5, size);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = c0;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(0, 0, size, size * 0.42);
      ctx.fillRect(0, size * 0.66, size, size * 0.34);
      ctx.restore();
      addEdgeWear(ctx, size, rand, '#cfd6de', 90);
      break;
    }

    case 'carbon_weave': {
      const cell = 10;
      for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
          const even = ((x / cell + y / cell) | 0) % 2 === 0;
          ctx.fillStyle = even ? c1 : c2;
          ctx.fillRect(x, y, cell - 1, cell - 1);
          ctx.fillStyle = c0;
          ctx.globalAlpha = 0.35;
          ctx.fillRect(x + (even ? 0 : 4), y + (even ? 4 : 0), cell - 4, 3);
          ctx.globalAlpha = 1;
        }
      }
      addEdgeWear(ctx, size, rand, '#9aa4b2', 55);
      break;
    }

    case 'anodized_fade': {
      const g = ctx.createLinearGradient(0, size * 0.15, size, size * 0.85);
      g.addColorStop(0, c0);
      g.addColorStop(0.42, c1);
      g.addColorStop(0.76, c2);
      g.addColorStop(1, c3);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      // Brushed metallic micro-streaks
      for (let i = 0; i < 480; i++) {
        ctx.strokeStyle = rand() > 0.5 ? '#ffffff' : c0;
        ctx.globalAlpha = 0.05 + rand() * 0.08;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y + (rand() - 0.5) * 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'damascus': {
      for (let y = 0; y < size; y += 3) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 12) {
          const offset = Math.sin(x * 0.04 + y * 0.05) * 10 + Math.cos(x * 0.09 - y * 0.03) * 6;
          if (x === 0) ctx.moveTo(x, y + offset);
          else ctx.lineTo(x, y + offset);
        }
        ctx.strokeStyle = y % 6 === 0 ? c2 : c1;
        ctx.globalAlpha = y % 6 === 0 ? 0.55 : 0.7;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'tiger_claw': {
      ctx.fillStyle = c0;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 3 === 0 ? c2 : c1;
        ctx.globalAlpha = i % 3 === 0 ? 0.92 : 0.58;
        const y0 = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        ctx.quadraticCurveTo(size * 0.45, y0 + (rand() - 0.5) * 90, size, y0 + (rand() - 0.5) * 60);
        ctx.lineTo(size, y0 + 14 + rand() * 18);
        ctx.quadraticCurveTo(size * 0.45, y0 + 20, 0, y0 + 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      addEdgeWear(ctx, size, rand, '#ffffff', 60);
      break;
    }

    case 'circuit_pulse': {
      ctx.strokeStyle = c2;
      for (let i = 0; i < 38; i++) {
        let x = Math.round(rand() * 16) * (size / 16);
        let y = Math.round(rand() * 16) * (size / 16);
        ctx.globalAlpha = 0.42 + rand() * 0.5;
        ctx.lineWidth = 1.6 + (i % 3 === 0 ? 1.4 : 0);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let seg = 0; seg < 4; seg++) {
          const dir = Math.floor(rand() * 4);
          const step = (1 + Math.floor(rand() * 3)) * (size / 16);
          if (dir === 0) x += step;
          else if (dir === 1) x -= step;
          else if (dir === 2) y += step;
          else y -= step;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = c2;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'plasma_core': {
      for (let i = -4; i < 18; i++) {
        const y = i * 24;
        ctx.strokeStyle = i % 2 === 0 ? c2 : c1;
        ctx.lineWidth = i % 3 === 0 ? 6 : 12;
        ctx.globalAlpha = 0.5 + rand() * 0.45;
        ctx.beginPath();
        ctx.moveTo(-20, y);
        ctx.bezierCurveTo(size * 0.3, y + 60, size * 0.65, y - 70, size + 20, y + 20);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      addSpraySpeckle(ctx, size, rand, 1800, c2, 0.35, 1.5);
      break;
    }

    case 'obsidian_gold': {
      ctx.fillStyle = c0;
      ctx.fillRect(0, 0, size, size);
      // Angular gilded plates & crimson/gold filigree veins
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 3 === 0 ? c2 : c1;
        ctx.globalAlpha = i % 3 === 0 ? 0.72 : 0.48;
        const x0 = rand() * size, y0 = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + 60 + rand() * 80, y0 - 20 + rand() * 40);
        ctx.lineTo(x0 + 20 + rand() * 60, y0 + 50 + rand() * 60);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = c3;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 18; i++) {
        ctx.globalAlpha = 0.65;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size * 0.4, y - 30 + rand() * 60);
        ctx.lineTo(size, y - 20 + rand() * 40);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      addSpraySpeckle(ctx, size, rand, 1200, c2, 0.25, 1.5);
      break;
    }
  }
}

export class SkinGenerator {
  private cache = new Map<string, WeaponMaterialSet>();

  public getMaterialSet(weapon: WeaponId, variant: SkinVariant): WeaponMaterialSet {
    const key = `${weapon}:${variant}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const created = this.buildMaterialSet(weapon, variant);
    this.cache.set(key, created);
    return created;
  }

  public getSwatchUrl(weapon: WeaponId, variant: SkinVariant): string {
    return this.getMaterialSet(weapon, variant).swatchUrl;
  }

  private buildMaterialSet(weapon: WeaponId, variant: SkinVariant): WeaponMaterialSet {
    if (variant === 'default') {
      const base = this.buildDefault(weapon);
      const [canvas, ctx] = makeCanvas(256);
      const rand = mulberry32(244 + weapon.length);
      ctx.fillStyle = '#c7ccd1';
      ctx.fillRect(0, 0, 256, 256);
      addSpraySpeckle(ctx, 256, rand, 2400, '#333741', 0.26, 0.92);
      addEdgeWear(ctx, 256, rand, '#f5f8ff', 190);
      const brushed = toTexture(canvas);
      // A tiny shared roughness variation gives painted steel and alloy a more
      // believable satin finish without adding geometry or another render pass.
      const [roughCanvas, roughCtx] = makeCanvas(128);
      roughCtx.fillStyle = 'rgb(172,172,172)';
      roughCtx.fillRect(0, 0, 128, 128);
      const roughRand = mulberry32(817 + weapon.length);
      for (let i = 0; i < 900; i++) {
        const shade = Math.round(145 + roughRand() * 58);
        roughCtx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
        roughCtx.fillRect(roughRand() * 128, roughRand() * 128, 1 + roughRand() * 3, 1);
      }
      const roughness = toTexture(roughCanvas, false);
      base.body.map = brushed;
      base.metal.map = brushed;
      base.body.roughnessMap = roughness;
      base.metal.roughnessMap = roughness;
      base.body.color.multiplyScalar(1.16);
      base.metal.color.multiplyScalar(1.12);
      base.body.roughness = Math.min(0.82, base.body.roughness + 0.08);
      base.metal.roughness = Math.min(0.72, base.metal.roughness + 0.06);
      return base;
    }

    const def = getSkinDef(variant);
    if (!def) return this.buildMaterialSet(weapon, 'default');
    return this.buildFromDefinition(def);
  }

  private buildFromDefinition(def: SkinDefinition): WeaponMaterialSet {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    paintPattern(ctx, size, def.pattern, def.colors, def.seed);
    const map = toTexture(canvas, true, 1.25);
    const roughBase = Math.round(def.roughness * 255);
    const roughnessMap = createRoughnessMap(128, roughBase, 38, def.seed + 17);

    const emissiveAmt = def.emissive ?? 0;
    const body = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      metalness: def.metalness,
      roughness: def.roughness,
      ...(emissiveAmt > 0 ? { emissiveMap: map, emissive: new THREE.Color(def.colors[2]), emissiveIntensity: emissiveAmt } : {}),
    });

    const accent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.colors[2]),
      metalness: Math.min(0.95, def.metalness + 0.12),
      roughness: Math.max(0.14, def.roughness - 0.1),
      ...(emissiveAmt > 0.35 ? { emissive: new THREE.Color(def.colors[2]), emissiveIntensity: emissiveAmt * 0.6 } : {}),
    });

    const furniture = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      color: new THREE.Color(def.colors[1]).lerp(new THREE.Color('#ffffff'), 0.35),
      metalness: Math.max(0.06, def.metalness * 0.55),
      roughness: Math.min(0.92, def.roughness + 0.14),
    });

    const metal = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.colors[3]),
      metalness: Math.min(0.92, Math.max(0.6, def.metalness + 0.15)),
      roughness: Math.max(0.18, def.roughness - 0.08),
    });

    const scope = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      metalness: def.metalness,
      roughness: def.roughness,
    });

    return {
      body,
      accent,
      furniture,
      metal,
      scope,
      swatchUrl: canvas.toDataURL('image/webp', 0.85),
    };
  }

  private makeSolidSwatch(colors: string[]): string {
    const [c, ctx] = makeCanvas(128);
    const g = ctx.createLinearGradient(0, 0, 128, 128);
    colors.forEach((col, i) => g.addColorStop(i / Math.max(1, colors.length - 1), col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return c.toDataURL('image/png');
  }

  private buildDefault(weapon: WeaponId): WeaponMaterialSet {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.78, roughness: 0.36 });
    const polymer = new THREE.MeshStandardMaterial({ color: 0x1e2024, metalness: 0.08, roughness: 0.78 });

    switch (weapon) {
      case 'glock18':
        return {
          body: new THREE.MeshStandardMaterial({ color: 0x32363c, metalness: 0.68, roughness: 0.42 }),
          accent: polymer,
          furniture: polymer,
          metal: darkMetal,
          swatchUrl: this.makeSolidSwatch(['#34383f', '#1c1e22']),
        };
      case 'deagle':
        return {
          body: new THREE.MeshStandardMaterial({ color: 0xc5cbd2, metalness: 0.9, roughness: 0.24 }),
          accent: new THREE.MeshStandardMaterial({ color: 0x9aa2ab, metalness: 0.85, roughness: 0.3 }),
          furniture: new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.1, roughness: 0.82 }),
          metal: darkMetal,
          swatchUrl: this.makeSolidSwatch(['#d2d8de', '#7d858e', '#24272b']),
        };
      case 'mp9':
        return {
          body: new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.45, roughness: 0.56 }),
          accent: new THREE.MeshStandardMaterial({ color: 0x3d4147, metalness: 0.3, roughness: 0.65 }),
          furniture: polymer,
          metal: darkMetal,
          swatchUrl: this.makeSolidSwatch(['#3c4047', '#212428']),
        };
      case 'ak47': {
        const woodTex = createWoodTexture('#8a522a', '#6e3d1c', '#4a2610', 47);
        return {
          body: new THREE.MeshStandardMaterial({ color: 0x2f3237, metalness: 0.76, roughness: 0.4 }),
          accent: new THREE.MeshStandardMaterial({ color: 0x23262a, metalness: 0.82, roughness: 0.35 }),
          furniture: new THREE.MeshStandardMaterial({ map: woodTex, metalness: 0.04, roughness: 0.62 }),
          metal: darkMetal,
          swatchUrl: this.makeSolidSwatch(['#2f3237', '#8a522a', '#4d2812']),
        };
      }
      case 'awp':
        return {
          body: new THREE.MeshStandardMaterial({ color: 0x3e4d37, metalness: 0.12, roughness: 0.68 }),
          accent: new THREE.MeshStandardMaterial({ color: 0x22252a, metalness: 0.78, roughness: 0.35 }),
          furniture: new THREE.MeshStandardMaterial({ color: 0x3b4934, metalness: 0.1, roughness: 0.72 }),
          metal: darkMetal,
          scope: new THREE.MeshStandardMaterial({ color: 0x1d2024, metalness: 0.75, roughness: 0.34 }),
          swatchUrl: this.makeSolidSwatch(['#3f4f38', '#22252a']),
        };
    }
  }

  public dispose() {
    const items = new Set<THREE.Material | THREE.Texture>();
    for (const set of this.cache.values()) {
      for (const mat of [set.accent, set.metal, set.furniture, set.scope, set.body]) {
        if (!mat) continue;
        items.add(mat);
        if (mat.map) items.add(mat.map);
        if (mat.roughnessMap) items.add(mat.roughnessMap);
      }
    }
    items.forEach(item => item.dispose());
    this.cache.clear();
  }
}
