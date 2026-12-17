import * as THREE from 'three';
import { layerAtlas } from '../render/SurfaceLibrary';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalize(
  canvas: HTMLCanvasElement,
  rx = 1,
  ry = 1,
  srgb = true
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface MapTextureLibrary {
  sandGround: THREE.CanvasTexture;
  asphaltGround: THREE.CanvasTexture;
  wallSandstone: THREE.CanvasTexture;
  wallConcrete: THREE.CanvasTexture;
  wallTrim: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  crateSteel: THREE.CanvasTexture;
  containerTeal: THREE.CanvasTexture;
  containerRust: THREE.CanvasTexture;
  siteDecalA: THREE.CanvasTexture;
  siteDecalB: THREE.CanvasTexture;
  wallSignA: THREE.CanvasTexture;
  wallSignB: THREE.CanvasTexture;
  wallSignMid: THREE.CanvasTexture;
  spawnDecalT: THREE.CanvasTexture;
  spawnDecalCT: THREE.CanvasTexture;
  doorWood: THREE.CanvasTexture;
}

function makePlasterWall(base: string, dark: string, gridAlpha: number, seed: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const r = seeded(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural plaster variation
  for (let i = 0; i < 180; i++) {
    ctx.globalAlpha = 0.03 + r() * 0.05;
    ctx.fillStyle = r() > 0.5 ? dark : '#ffffff';
    const x = r() * 512;
    const y = r() * 512;
    ctx.fillRect(x, y, 20 + r() * 70, 12 + r() * 50);
  }

  // Fine mineral grain
  for (let i = 0; i < 3500; i++) {
    ctx.globalAlpha = 0.05 + r() * 0.06;
    ctx.fillStyle = r() > 0.5 ? dark : '#f8f2e6';
    ctx.fillRect(r() * 512, r() * 512, 2, 2);
  }

  layerAtlas(ctx, seed === 303 ? 0 : seed === 404 ? 1 : 3, seed === 505 ? 'overlay' : 'source-over', 0.88);
  ctx.globalAlpha = gridAlpha;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 256) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  // Subtle dark baseboard weathering strip at bottom of tile
  const bg = ctx.createLinearGradient(0, 440, 0, 512);
  bg.addColorStop(0, 'rgba(55,48,40,0)');
  bg.addColorStop(1, 'rgba(55,48,40,0.22)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 440, 512, 72);

  return finalize(c, 1, 1);
}

function makeGround(base: string, speckleA: string, speckleB: string, seed: number, tileLines = true): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const r = seeded(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    ctx.globalAlpha = 0.06 + r() * 0.1;
    ctx.fillStyle = r() > 0.5 ? speckleA : speckleB;
    const s = 1 + r() * 3.5;
    ctx.fillRect(r() * 512, r() * 512, s, s);
  }

  layerAtlas(ctx, seed === 101 ? 2 : 1, seed === 101 ? 'source-over' : 'soft-light', seed === 101 ? 0.86 : 1);
  if (tileLines) {
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = speckleA;
    ctx.lineWidth = 2;
    for (let p = 0; p <= 512; p += 256) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return finalize(c, 1, 1);
}

function makeCrate(base: string, frame: string, accent: string, seed: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const r = seeded(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  if (seed !== 707) {
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = r() < 0.5 ? '#170f09' : '#ffca96';
      ctx.globalAlpha = 0.07 + r() * 0.1;
      ctx.fillRect(r() * 256, r() * 256, r() * 120, r() * 2);
    }
  }

  // Horizontal planks / ribs
  ctx.strokeStyle = frame;
  ctx.lineWidth = 3;
  for (let y = 32; y < 256; y += 32) {
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Diagonal brace
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = frame;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(16, 240);
  ctx.lineTo(240, 16);
  ctx.stroke();

  // Outer structural frame
  ctx.globalAlpha = 1;
  ctx.strokeStyle = frame;
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);

  // Subtle corner bolts & stencil stripe
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.7;
  ctx.fillRect(28, 112, 54, 14);
  ctx.globalAlpha = 0.95;
  ctx.font = 'bold 9px monospace';
  ctx.fillStyle = '#242932';
  ctx.fillText('OP-' + seed, 34, 122);
  for (const x of [11, 245]) for (const y of [12, 121, 245]) {
    ctx.fillStyle = '#251d19';
    ctx.beginPath();ctx.arc(x, y, 5, 0, Math.PI * 2);ctx.fill();
    ctx.fillStyle = '#978775';
    ctx.beginPath();ctx.arc(x-1, y-1, 3, 0, Math.PI * 2);ctx.fill();
  }
  layerAtlas(ctx, 3, 'overlay', 0.92);
  for (let i = 0; i < 600; i++) {
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = r() > 0.5 ? '#000' : '#fff';
    ctx.fillRect(r() * 256, r() * 256, 2, 2);
  }
  ctx.globalAlpha = 1;
  return finalize(c, 1, 1);
}

function makeCorrugatedContainer(base: string, ribDark: string, ribLight: string, label: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);

  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = ribDark;
    ctx.fillRect(x, 0, 8, 256);
    ctx.fillStyle = ribLight;
    ctx.fillRect(x + 8, 0, 5, 256);
  }

  // Top & bottom frame beams
  ctx.fillStyle = ribDark;
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 238, 512, 18);

  // Stenciled cargo ID
  ctx.fillStyle = 'rgba(245,240,225,0.78)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(label, 34, 62);
  ctx.fillStyle = 'rgba(245,240,225,0.45)';
  ctx.fillRect(34, 72, 128, 4);
  ctx.fillStyle = '#ebe9c4';
  ctx.font = 'italic bold 61px sans-serif';
  ctx.fillText('///', 353, 195);
  layerAtlas(ctx, 3, 'overlay', 1);

  return finalize(c, 1, 1);
}

function makeSiteDecal(letter: 'A' | 'B', color: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // Translucent tinted concrete pad
  ctx.fillStyle = 'rgba(20, 18, 16, 0.14)';
  ctx.fillRect(10, 10, 492, 492);

  // Hazard stripe border
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 22;
  ctx.setLineDash([42, 22]);
  ctx.strokeRect(22, 22, 468, 468);
  ctx.restore();

  // Inner ring + crisp stencil letter
  ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(256, 256, 138, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = 'bold 210px Rajdhani, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 256, 270);

  ctx.font = 'bold 28px monospace';
  ctx.fillText('BOMBA ALANI // C4', 256, 430);
  ctx.globalAlpha = 1;

  return finalize(c, 1, 1);
}

function makeWallSign(text: string, sub: string, bg: string, fg: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = fg;
  ctx.font = 'bold 148px Rajdhani, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 114);

  ctx.font = 'bold 30px monospace';
  ctx.fillText(sub, 256, 206);
  return finalize(c, 1, 1);
}

function makeSpawnDecal(label: string, color: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.globalAlpha = 0.55;
  ctx.strokeRect(16, 16, 480, 224);
  ctx.fillStyle = color;
  ctx.font = 'bold 64px Rajdhani, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 128);
  return finalize(c, 1, 1);
}

export function createMapTextures(): MapTextureLibrary {
  return {
    sandGround: makeGround('#cbb592', '#a68f6d', '#dfd0b4', 101, false),
    asphaltGround: makeGround('#898584', '#514b44', '#95908c', 202, true),
    wallSandstone: makePlasterWall('#e2d5bf', '#9f8f76', 0.16, 303),
    wallConcrete: makePlasterWall('#c9c5bc', '#7b7870', 0.2, 404),
    wallTrim: makePlasterWall('#d9dbda', '#3f3c37', 0.05, 505),
    crateWood: makeCrate('#a98253', '#6e502d', '#d8c398', 606),
    crateSteel: makeCrate('#6f797d', '#444c50', '#d8a648', 707),
    containerTeal: makeCorrugatedContainer('#355e6b', '#223e47', '#487988', 'OUTPOST-A04'),
    containerRust: makeCorrugatedContainer('#8c4c34', '#5c2f1f', '#a96247', 'CARGO-B12'),
    siteDecalA: makeSiteDecal('A', '#d94b34'),
    siteDecalB: makeSiteDecal('B', '#e09a2b'),
    wallSignA: makeWallSign('A  →', 'BOMBA ALANI A', '#2a2420', '#e65b3e'),
    wallSignB: makeWallSign('←  B', 'BOMBA ALANI B', '#2a2420', '#eab03b'),
    wallSignMid: makeWallSign('MID', 'ORTA KORİDOR', '#25282c', '#d8cbb4'),
    spawnDecalT: makeSpawnDecal('T-SPAWN // SALDIRI', '#d99b38'),
    spawnDecalCT: makeSpawnDecal('CT-SPAWN // SAVUNMA', '#5ca4e8'),
    doorWood: makeCrate('#725c42', '#443525', '#9e8666', 808),
  };
}
