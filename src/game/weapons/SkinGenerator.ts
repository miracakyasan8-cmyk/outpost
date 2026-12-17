import * as THREE from 'three';
import { getSkinDef, RARITIES, type PatternStyle, type SkinDefinition } from '../progression/skinCatalog';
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
  // Keep texture filtering mobile-friendly; the renderer clamps this to its device cap.
  tex.anisotropy = 2;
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

function createNormalMap(source: HTMLCanvasElement, size: number, seed: number): THREE.DataTexture {
  const [, sampleCtx] = makeCanvas(size);
  sampleCtx.drawImage(source, 0, 0, size, size);
  const src = sampleCtx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  const noise = mulberry32(seed);
  for (let i = 0; i < height.length; i++) {
    const p = i * 4;
    height[i] = (src[p] * 0.3 + src[p + 1] * 0.59 + src[p + 2] * 0.11) + (noise() - 0.5) * 10;
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const left = height[y * size + ((x - 1 + size) % size)];
      const right = height[y * size + ((x + 1) % size)];
      const up = height[((y - 1 + size) % size) * size + x];
      const down = height[((y + 1) % size) * size + x];
      const nx = (left - right) * 0.65;
      const ny = (up - down) * 0.65;
      const length = Math.hypot(nx, ny, 255);
      const p = i * 4;
      data[p] = Math.round(127.5 + (nx / length) * 127.5);
      data[p + 1] = Math.round(127.5 + (ny / length) * 127.5);
      data[p + 2] = Math.round(127.5 + (255 / length) * 127.5);
      data[p + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.flipY = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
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

    case 'dragon_scale': {
      ctx.fillStyle = c0;
      ctx.fillRect(0, 0, size, size);
      const w = 28, h = 22;
      for (let row = -1; row < size / h + 2; row++) {
        for (let col = -1; col < size / w + 2; col++) {
          const x = col * w + (row % 2) * (w / 2), y = row * h;
          const color = rand() > 0.55 ? c1 : c0;
          const g = ctx.createLinearGradient(x, y, x + w, y + h);
          g.addColorStop(0, c2); g.addColorStop(0.22, color); g.addColorStop(1, c0);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(x, y + h); ctx.quadraticCurveTo(x + 2, y, x + w / 2, y - 2);
          ctx.quadraticCurveTo(x + w - 2, y, x + w, y + h); ctx.quadraticCurveTo(x + w / 2, y + h * 0.72, x, y + h);
          ctx.fill();
          ctx.strokeStyle = c3; ctx.globalAlpha = 0.42; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.globalAlpha = 0.28; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x + 5, y + h * 0.55); ctx.quadraticCurveTo(x + w / 2, y + 2, x + w - 5, y + h * 0.55); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      break;
    }

    case 'ice_facet':
    case 'crystal_shard': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      const shard = pattern === 'crystal_shard';
      for (let i = 0; i < 82; i++) {
        const x = rand() * size, y = rand() * size;
        const length = (shard ? 36 : 24) + rand() * (shard ? 92 : 58);
        const width = 8 + rand() * (shard ? 25 : 36);
        const lean = (rand() - 0.5) * 42;
        const g = ctx.createLinearGradient(x, y, x + lean, y + length);
        g.addColorStop(0, rand() > 0.5 ? c2 : c1); g.addColorStop(0.55, c0); g.addColorStop(1, c3);
        ctx.fillStyle = g; ctx.globalAlpha = 0.26 + rand() * 0.48;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + width + lean, y + length * 0.76);
        ctx.lineTo(x + lean, y + length); ctx.lineTo(x - width * 0.22, y + length * 0.38); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = c3; ctx.globalAlpha = shard ? 0.54 : 0.34; ctx.lineWidth = shard ? 1.6 : 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lean, y + length); ctx.stroke();
      }
      ctx.globalAlpha = 1; addSpraySpeckle(ctx, size, rand, 540, '#ffffff', 0.55, 1.5);
      break;
    }

    case 'lava_vein': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 24; i++) {
        let x = rand() * size, y = rand() * size;
        const points: [number, number][] = [[x, y]];
        for (let step = 0; step < 5; step++) { x += (rand() - 0.5) * 94; y += 28 + rand() * 52; points.push([x, y]); }
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath(); ctx.moveTo(...points[0]);
          points.slice(1).forEach(([px, py]) => ctx.lineTo(px, py));
          ctx.strokeStyle = layer === 0 ? c1 : layer === 1 ? c2 : c3;
          ctx.lineWidth = layer === 0 ? 11 : layer === 1 ? 5 : 1.4;
          ctx.globalAlpha = layer === 0 ? 0.72 : layer === 1 ? 0.78 : 0.9;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 14; i++) {
        const x = rand() * size, y = rand() * size, r = 14 + rand() * 36;
        const glow = ctx.createRadialGradient(x, y, 1, x, y, r); glow.addColorStop(0, c2); glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.3; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1; break;
    }

    case 'cyber_grid': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      const cell = 32;
      for (let y = 8; y < size; y += cell) for (let x = 8; x < size; x += cell) {
        const w = 18 + rand() * 10, h = 14 + rand() * 12;
        ctx.fillStyle = rand() > 0.5 ? c1 : '#111820'; ctx.globalAlpha = 0.76;
        ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
        ctx.strokeStyle = c2; ctx.globalAlpha = 0.68; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x + w, y + h / 2); ctx.lineTo(x + w + 7, y + h / 2); ctx.lineTo(x + w + 7, y + h + 7); ctx.stroke();
        ctx.fillStyle = c3; ctx.beginPath(); ctx.arc(x + w + 7, y + h + 7, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.08; ctx.lineWidth = 1;
      for (let y = 0; y < size; y += 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }
      ctx.globalAlpha = 1; break;
    }

    case 'neon_pulse': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = c1; ctx.globalAlpha = 0.34; ctx.lineWidth = 1;
      for (let i = 0; i < size; i += 28) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke(); }
      for (let i = 0; i < 10; i++) {
        const y = rand() * size, phase = rand() * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(-20, y);
        ctx.bezierCurveTo(size * 0.25, y + Math.sin(phase) * 40, size * 0.7, y - Math.cos(phase) * 65, size + 20, y + 20);
        ctx.strokeStyle = c2; ctx.globalAlpha = 0.2; ctx.lineWidth = 12; ctx.stroke();
        ctx.strokeStyle = c3; ctx.globalAlpha = 0.9; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.globalAlpha = 1; break;
    }

    case 'mil_camo': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      for (const [color, count] of [[c1, 24], [c2, 18], [c3, 10]] as const) {
        ctx.fillStyle = color;
        for (let i = 0; i < count; i++) {
          const x = rand() * size, y = rand() * size, r = 12 + rand() * 44;
          ctx.globalAlpha = 0.48 + rand() * 0.34; ctx.beginPath(); ctx.moveTo(x, y - r * 0.45);
          ctx.bezierCurveTo(x + r, y - r, x + r * 0.65, y + r * 0.38, x + r * 0.12, y + r * 0.72);
          ctx.bezierCurveTo(x - r, y + r, x - r * 0.8, y - r * 0.35, x, y - r * 0.45); ctx.fill();
        }
      }
      ctx.globalAlpha = 1; addSpraySpeckle(ctx, size, rand, 2600, c3, 0.13, 1.8); break;
    }

    case 'galaxy_swirl': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 12; i++) {
        const x = rand() * size, y = rand() * size, r = 32 + rand() * 92;
        const nebula = ctx.createRadialGradient(x, y, 2, x, y, r);
        nebula.addColorStop(0, c2); nebula.addColorStop(0.42, c1); nebula.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.45; ctx.fillStyle = nebula; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.52; ctx.strokeStyle = c3; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, y, r * 0.75, r * 0.24, rand() * 2, 0, Math.PI * 1.65); ctx.stroke();
      }
      ctx.globalAlpha = 1; addSpraySpeckle(ctx, size, rand, 720, '#ffffff', 0.9, 1.2); break;
    }

    case 'dark_energy': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 14; i++) {
        const x = rand() * size, y = rand() * size, r = 30 + rand() * 80;
        const fog = ctx.createRadialGradient(x, y, 3, x, y, r);
        fog.addColorStop(0, i % 2 ? c2 : c3); fog.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.3; ctx.fillStyle = fog; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 18; i++) {
        let x = rand() * size, y = rand() * size; ctx.beginPath(); ctx.moveTo(x, y);
        for (let j = 0; j < 5; j++) { x += (rand() - 0.5) * 74; y += (rand() - 0.5) * 74; ctx.lineTo(x, y); }
        ctx.strokeStyle = i % 2 ? c2 : c3; ctx.lineWidth = 1 + rand() * 2; ctx.globalAlpha = 0.55; ctx.stroke();
      }
      ctx.globalAlpha = 1; break;
    }

    case 'gold_filagree': {
      ctx.fillStyle = c0; ctx.fillRect(0, 0, size, size);
      for (let y = 20; y < size; y += 64) for (let x = 20; x < size; x += 64) {
        const r = 18 + rand() * 6;
        ctx.strokeStyle = c2; ctx.lineWidth = 1.8; ctx.globalAlpha = 0.82;
        ctx.beginPath(); ctx.moveTo(x - r, y); ctx.bezierCurveTo(x - r, y - r, x + r, y - r, x + r, y);
        ctx.bezierCurveTo(x + r, y + r, x - r, y + r, x - r, y); ctx.stroke();
        ctx.strokeStyle = c3; ctx.lineWidth = 1; ctx.beginPath();
        ctx.ellipse(x, y, r * 0.42, r * 0.95, Math.PI / 4, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = c3; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1; break;
    }

    case 'wood_grain': {
      const wood = ctx.createLinearGradient(0, 0, size, size * 0.28);
      wood.addColorStop(0, c3); wood.addColorStop(0.22, c0); wood.addColorStop(0.5, c1); wood.addColorStop(0.78, c0); wood.addColorStop(1, c2);
      ctx.fillStyle = wood; ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 190; i++) {
        const y = rand() * size;
        ctx.strokeStyle = i % 4 === 0 ? c3 : i % 3 === 0 ? c2 : '#edc58a';
        ctx.globalAlpha = 0.08 + rand() * 0.18; ctx.lineWidth = 0.45 + rand() * 1.35;
        ctx.beginPath(); ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.28, y + Math.sin(i) * 7, size * 0.68, y + Math.cos(i * 0.6) * 8, size, y + (rand() - 0.5) * 7);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const x = 30 + rand() * (size - 60), y = rand() * size, rx = 8 + rand() * 10;
        ctx.globalAlpha = 0.26; ctx.strokeStyle = c3; ctx.lineWidth = 1.2;
        for (let ring = 0; ring < 3; ring++) {
          ctx.beginPath(); ctx.ellipse(x, y, rx + ring * 3, 2.5 + ring * 1.2, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1; addEdgeWear(ctx, size, rand, '#d5ad76', 85); break;
    }
  }
}

/** A compact, tiling emission layer used only by Epic+ finishes. The map is
 * deliberately low-resolution and monochrome; the material supplies its tint. */
function createFlowMap(pattern: PatternStyle, seed: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(seed ^ 0x39a5d17);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 5;
  ctx.strokeStyle = '#fff';

  if (pattern === 'dragon_scale') {
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.5;
    for (let y = -12; y < size + 18; y += 18) {
      for (let x = -10; x < size + 20; x += 19) {
        const ox = (Math.round(y / 18) % 2) * 9;
        ctx.beginPath();
        ctx.arc(x + ox, y, 10, 0.12, Math.PI - 0.12);
        ctx.stroke();
      }
    }
  } else if (pattern === 'ice_facet' || pattern === 'crystal_shard') {
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 1.4;
    for (let x = -18; x < size + 20; x += 27) {
      ctx.beginPath();
      ctx.moveTo(x, -8);
      ctx.lineTo(x + 13, 30 + rand() * 22);
      ctx.lineTo(x - 2 + rand() * 15, 72 + rand() * 20);
      ctx.lineTo(x + 12, size + 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 13, 30 + rand() * 22);
      ctx.lineTo(x + 26, 46 + rand() * 20);
      ctx.stroke();
    }
  } else if (pattern === 'lava_vein' || pattern === 'plasma_core') {
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 9; i++) {
      let x = rand() * size;
      let y = -8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      while (y < size + 8) {
        y += 11 + rand() * 14;
        x += (rand() - 0.5) * 26;
        ctx.lineTo(x, y);
        if (rand() > 0.5) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rand() - 0.5) * 38, y + 12 + rand() * 18);
          ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
    }
  } else if (pattern === 'circuit_pulse' || pattern === 'cyber_grid' || pattern === 'neon_pulse') {
    ctx.globalAlpha = 0.74;
    ctx.lineWidth = 1.5;
    for (let y = 12; y < size; y += 24) {
      const start = Math.round(rand() * 3) * 24;
      ctx.beginPath();
      ctx.moveTo(-4, y);
      for (let x = start; x < size + 10; x += 24) {
        const nodeY = y + (rand() - 0.5) * 12;
        ctx.lineTo(x, nodeY);
        ctx.lineTo(x + 8, nodeY);
        ctx.lineTo(x + 8, y + (rand() - 0.5) * 24);
      }
      ctx.lineTo(size + 4, y);
      ctx.stroke();
      for (let x = start; x < size; x += 24) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'galaxy_swirl' || pattern === 'dark_energy') {
    ctx.globalAlpha = 0.66;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const cx = rand() * size, cy = rand() * size;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 14 + rand() * 22, 6 + rand() * 15, rand() * Math.PI, 0, Math.PI * (1.35 + rand() * 0.6));
      ctx.stroke();
    }
    for (let i = 0; i < 42; i++) {
      ctx.globalAlpha = 0.35 + rand() * 0.65;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 0.6 + rand() * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'gold_filagree' || pattern === 'obsidian_gold') {
    ctx.globalAlpha = 0.76;
    ctx.lineWidth = 1.2;
    for (let y = 16; y < size; y += 30) {
      for (let x = 16; x < size; x += 30) {
        const r = 8 + rand() * 4;
        ctx.beginPath();
        ctx.moveTo(x - r, y);
        ctx.bezierCurveTo(x - r, y - r, x + r, y - r, x + r, y);
        ctx.bezierCurveTo(x + r, y + r, x - r, y + r, x - r, y);
        ctx.stroke();
      }
    }
  } else {
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const y = i * 21 - 7;
      ctx.beginPath();
      ctx.moveTo(-8, y + rand() * 16);
      ctx.bezierCurveTo(34, y - 18, 83, y + 28, size + 8, y + rand() * 18);
      ctx.stroke();
    }
  }

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  const texture = toTexture(canvas, true);
  texture.userData.surfaceFlow = true;
  return texture;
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
    if (variant === 'default') return `./art/items/${weapon}-default.webp`;
    const def = getSkinDef(variant);
    if (!def) return `./art/items/${weapon}-default.webp`;
    const [canvas, ctx] = makeCanvas(128);
    paintPattern(ctx, 128, def.pattern, def.colors, def.seed);
    return canvas.toDataURL('image/webp', 0.78);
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
    const normalMap = createNormalMap(canvas, 128, def.seed + 31);
    normalMap.repeat.set(1.25, 1.25);
    const woodFinish = def.pattern === 'wood_grain';
    const bodyMap = woodFinish ? undefined : map;
    const bodyRoughnessMap = woodFinish ? undefined : roughnessMap;
    const bodyNormalMap = woodFinish ? undefined : normalMap;

    const emissiveAmt = def.emissive ?? 0;
    const animatedFinish = RARITIES[def.rarity].order >= RARITIES.epic.order;
    const flowMap = animatedFinish ? createFlowMap(def.pattern, def.seed) : undefined;
    if (flowMap) flowMap.repeat.set(1.25, 1.25);
    const body = new THREE.MeshPhysicalMaterial({
      map: bodyMap,
      roughnessMap: bodyRoughnessMap,
      normalMap: bodyNormalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      clearcoat: def.metalness > 0.7 ? 0.24 : 0.1,
      clearcoatRoughness: Math.min(0.48, def.roughness + 0.12),
      color: woodFinish ? new THREE.Color(def.colors[3]) : new THREE.Color('#ffffff'),
      metalness: woodFinish ? 0.72 : def.metalness,
      roughness: woodFinish ? 0.42 : def.roughness,
      ...(!woodFinish && flowMap
        ? { emissiveMap: flowMap, emissive: new THREE.Color(def.colors[2]), emissiveIntensity: Math.max(0.16, emissiveAmt || 0.2) }
        : emissiveAmt > 0 && !woodFinish
          ? { emissiveMap: map, emissive: new THREE.Color(def.colors[2]), emissiveIntensity: emissiveAmt }
          : {}),
    });
    if (flowMap) {
      body.userData.surfaceFlow = true;
      body.userData.surfaceGlow = body.emissiveIntensity;
    }

    const accent = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(def.colors[2]),
      metalness: Math.min(0.95, def.metalness + 0.12),
      roughness: Math.max(0.14, def.roughness - 0.1),
      clearcoat: 0.22,
      clearcoatRoughness: Math.max(0.16, def.roughness),
      ...(emissiveAmt > 0.35 ? { emissive: new THREE.Color(def.colors[2]), emissiveIntensity: emissiveAmt * 0.6 } : {}),
    });

    const furniture = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      color: woodFinish ? new THREE.Color('#ffffff') : new THREE.Color(def.colors[1]).lerp(new THREE.Color('#ffffff'), 0.35),
      metalness: woodFinish ? 0.04 : Math.max(0.06, def.metalness * 0.55),
      roughness: woodFinish ? 0.78 : Math.min(0.92, def.roughness + 0.14),
    });

    const metal = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.colors[3]),
      metalness: Math.min(0.92, Math.max(0.6, def.metalness + 0.15)),
      roughness: Math.max(0.18, def.roughness - 0.08),
    });

    const scope = new THREE.MeshStandardMaterial({
      map: bodyMap,
      roughnessMap: bodyRoughnessMap,
      normalMap: bodyNormalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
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

  private collectSetResources(set: WeaponMaterialSet, resources: Set<THREE.Material | THREE.Texture>): void {
    for (const mat of [set.accent, set.metal, set.furniture, set.scope, set.body]) {
      if (!mat) continue;
      resources.add(mat);
      for (const texture of [mat.map, mat.roughnessMap, mat.normalMap, mat.emissiveMap]) {
        if (texture) resources.add(texture);
      }
    }
  }

  public evict(weapon: WeaponId, variant: SkinVariant): void {
    const key = `${weapon}:${variant}`;
    const set = this.cache.get(key);
    if (!set) return;
    this.cache.delete(key);
    const resources = new Set<THREE.Material | THREE.Texture>();
    this.collectSetResources(set, resources);
    resources.forEach(resource => resource.dispose());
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
    const resources = new Set<THREE.Material | THREE.Texture>();
    for (const set of this.cache.values()) this.collectSetResources(set, resources);
    resources.forEach(resource => resource.dispose());
    this.cache.clear();
  }
}
