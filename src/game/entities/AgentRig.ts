import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HitZone, Team, WeaponId } from '../types';

type Triple = [number, number, number];
type ShapeKind = 'box' | 'oval' | 'cyl' | 'taper';
type MatKind = 'clothCT' | 'clothT' | 'gear' | 'metal' | 'optic';

interface Part {
  color: number;
  at: Triple;
  size: Triple;
  shape?: ShapeKind;
  rot?: Triple;
  quat?: THREE.Quaternion;
}

const UP = new THREE.Vector3(0, 1, 0);

function p(
  color: number,
  at: Triple,
  size: Triple,
  shape: ShapeKind = 'box',
  rot?: Triple
): Part {
  return { color, at, size, shape, rot };
}

/** Connects two 3D points cleanly with an oriented tapered/cylindrical segment (no joint gaps). */
function limb(
  color: number,
  from: Triple,
  to: Triple,
  rx: number,
  rz: number,
  shape: ShapeKind = 'taper'
): Part {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  // Orient +Y from `to` toward `from` so 'taper' is wider at `from` (shoulder/hip/knee) and narrower at `to`.
  const dir = a.clone().sub(b);
  const len = Math.max(0.005, dir.length());
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  return { color, at: [mid.x, mid.y, mid.z], size: [rx, len, rz], shape, quat };
}

function makeCamoTexture(seed: number, style: 'urban' | 'arid'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  let n = seed >>> 0;
  const rand = () => ((n = Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;

  ctx.fillStyle = style === 'urban' ? '#b8bec6' : '#c6bfb2';
  ctx.fillRect(0, 0, 256, 256);

  const tones =
    style === 'urban'
      ? ['#555e6a', '#7c8794', '#9aa4b0', '#e2e7ed']
      : ['#635b50', '#8d8272', '#b3a896', '#ebe3d5'];

  if (style === 'urban') {
    // Crisp tactical digital/angular blocks
    for (let i = 0; i < 190; i++) {
      const x = Math.floor(rand() * 32) * 8;
      const y = Math.floor(rand() * 32) * 8;
      ctx.fillStyle = tones[i % tones.length];
      for (let j = 0; j < 5; j++) {
        ctx.fillRect(
          (x + Math.floor(rand() * 3) * 6) % 256,
          (y + Math.floor(rand() * 3) * 6) % 256,
          8 + Math.floor(rand() * 3) * 6,
          6 + Math.floor(rand() * 2) * 6
        );
      }
    }
  } else {
    // Layered arid desert multi-cam patches
    for (let i = 0; i < 140; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      ctx.fillStyle = tones[i % tones.length];
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + rand() * 22, 4 + rand() * 11, (rand() - 0.5) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle ripstop fabric micro-grid
  ctx.fillStyle = 'rgba(0, 0, 0, 0.09)';
  for (let i = 0; i < 256; i += 4) {
    ctx.fillRect(0, i, 256, 1);
    ctx.fillRect(i, 0, 1, 256);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Shared camo texture helper (also used by first-person WeaponViewModel sleeves). */
export function camouflage(): THREE.CanvasTexture {
  return makeCamoTexture(87344, 'urban');
}

function makeCorduraTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.09)';
  for (let y = 0; y < 128; y += 2) {
    for (let x = (y % 4 === 0 ? 0 : 1); x < 128; x += 2) {
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function contactShadow(): THREE.MeshBasicMaterial {
  const image = document.createElement('canvas');
  image.width = image.height = 64;
  const ctx = image.getContext('2d')!;
  const fill = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, '#080509bd');
  fill.addColorStop(0.55, '#08050955');
  fill.addColorStop(1, '#08050900');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(image),
    transparent: true,
    depthWrite: false,
  });
}

function makePrimitive(kind: ShapeKind): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (kind === 'oval') g = new THREE.SphereGeometry(0.5, 16, 12);
  else if (kind === 'cyl') g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  else if (kind === 'taper') g = new THREE.CylinderGeometry(0.5, 0.39, 1, 12);
  else g = new RoundedBoxGeometry(1, 1, 1, 2, 0.11);
  if (g.index) {
    const nonIdx = g.toNonIndexed();
    g.dispose();
    g = nonIdx;
  }
  // Keep attribute layout strictly identical for mergeGeometries
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
  }
  return g;
}

/**
 * Merges rigid character sub-parts per joint and material tier so detailed tactical
 * operators render with minimal draw calls.
 */
export class AgentKit {
  private cache = new Map<string, THREE.BufferGeometry>();
  private mats: Record<MatKind, THREE.MeshStandardMaterial>;
  public collider = new THREE.BoxGeometry(1, 1, 1);
  public shadowGeo = new THREE.PlaneGeometry(1.18, 1.48);
  public shadow = contactShadow();
  public glintGeo = new THREE.OctahedronGeometry(0.068);
  public glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.3, 2.4, 0.56) });
  public invisible = new THREE.MeshBasicMaterial({ visible: false });

  constructor() {
    this.mats = {
      clothCT: new THREE.MeshStandardMaterial({
        map: makeCamoTexture(87344, 'urban'),
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.02,
      }),
      clothT: new THREE.MeshStandardMaterial({
        map: makeCamoTexture(41927, 'arid'),
        vertexColors: true,
        roughness: 0.93,
        metalness: 0.02,
      }),
      gear: new THREE.MeshStandardMaterial({
        map: makeCorduraTexture(),
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.12,
      }),
      metal: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.34,
        metalness: 0.76,
      }),
      optic: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.14,
        metalness: 0.62,
        emissive: new THREE.Color(0x1b222c),
        emissiveIntensity: 0.45,
      }),
    };
  }

  public joint(parent: THREE.Group, key: string, parts: Part[], mat: MatKind): THREE.Mesh {
    let geometry = this.cache.get(key);
    if (!geometry) {
      const mat4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const euler = new THREE.Euler();
      const quat = new THREE.Quaternion();
      const rgb = new THREE.Color();

      const pieces = parts.map(part => {
        const piece = makePrimitive(part.shape ?? 'box');
        rgb.setHex(part.color);
        const count = piece.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
        piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        pos.set(...part.at);
        scale.set(...part.size);
        if (part.quat) quat.copy(part.quat);
        else if (part.rot) quat.setFromEuler(euler.set(...part.rot));
        else quat.identity();
        mat4.compose(pos, quat, scale);
        piece.applyMatrix4(mat4);
        return piece;
      });

      geometry = mergeGeometries(pieces, false);
      pieces.forEach(piece => piece.dispose());
      this.cache.set(key, geometry);
    }
    const mesh = new THREE.Mesh(geometry, this.mats[mat]);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  public dispose() {
    this.cache.forEach(geometry => geometry.dispose());
    this.cache.clear();
    for (const mat of Object.values(this.mats)) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.shadowGeo.dispose();
    this.shadow.map?.dispose();
    this.shadow.dispose();
    this.glintGeo.dispose();
    this.glint.dispose();
    this.collider.dispose();
    this.invisible.dispose();
  }
}

function pivot(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function buildThirdPersonWeapon(weapon: WeaponId): { metal: Part[]; gear: Part[]; muzzleZ: number; muzzleX: number; muzzleY: number } {
  const gun = 0x22272e;
  const dark = 0x13161b;
  const steel = 0xbec7d1;
  const wood = 0x874e26;
  const olive = 0x415238;
  const wx = weapon === 'glock18' || weapon === 'deagle' ? 0.055 : 0.088;
  const wy = -0.055;

  switch (weapon) {
    case 'glock18':
      return {
        muzzleX: wx, muzzleY: wy + 0.015, muzzleZ: -0.54,
        metal: [
          p(gun, [wx, wy + 0.016, -0.40], [0.036, 0.038, 0.21]),
          p(steel, [wx + 0.01, wy + 0.024, -0.39], [0.018, 0.014, 0.045]),
          p(dark, [wx, wy + 0.016, -0.51], [0.018, 0.03, 0.018], 'cyl', [Math.PI / 2, 0, 0]),
        ],
        gear: [
          p(dark, [wx, wy - 0.012, -0.40], [0.034, 0.026, 0.195]),
          p(dark, [wx, wy - 0.068, -0.335], [0.032, 0.105, 0.05], 'box', [-0.26, 0, 0]),
          p(dark, [wx, wy - 0.036, -0.395], [0.018, 0.03, 0.05]),
        ],
      };
    case 'deagle':
      return {
        muzzleX: wx, muzzleY: wy + 0.02, muzzleZ: -0.60,
        metal: [
          p(steel, [wx, wy + 0.02, -0.43], [0.044, 0.048, 0.27]),
          p(0x959ea8, [wx, wy - 0.01, -0.42], [0.04, 0.03, 0.25]),
          p(gun, [wx, wy + 0.022, -0.57], [0.026, 0.035, 0.026], 'cyl', [Math.PI / 2, 0, 0]),
        ],
        gear: [
          p(dark, [wx, wy - 0.072, -0.33], [0.038, 0.115, 0.058], 'box', [-0.24, 0, 0]),
          p(gun, [wx, wy - 0.038, -0.40], [0.02, 0.034, 0.06]),
        ],
      };
    case 'mp9':
      return {
        muzzleX: wx, muzzleY: wy + 0.01, muzzleZ: -0.67,
        metal: [
          p(gun, [wx, wy + 0.014, -0.34], [0.052, 0.062, 0.31]),
          p(dark, [wx, wy + 0.052, -0.34], [0.03, 0.014, 0.27]),
          p(gun, [wx, wy + 0.074, -0.31], [0.03, 0.032, 0.055]), // micro reflex
          p(0x3a434e, [wx, wy + 0.012, -0.56], [0.036, 0.15, 0.036], 'cyl', [Math.PI / 2, 0, 0]), // suppressor
          p(dark, [wx, wy - 0.145, -0.26], [0.028, 0.17, 0.042], 'box', [-0.18, 0, 0]), // long mag
          p(gun, [wx, wy + 0.004, -0.11], [0.02, 0.028, 0.16]), // folding stock
        ],
        gear: [
          p(dark, [wx, wy - 0.03, -0.33], [0.046, 0.03, 0.26]),
          p(dark, [wx, wy - 0.078, -0.27], [0.038, 0.095, 0.052], 'box', [-0.18, 0, 0]),
          p(dark, [wx, wy - 0.075, -0.43], [0.03, 0.088, 0.034], 'box', [0.12, 0, 0]), // foregrip
          p(dark, [wx, wy - 0.012, -0.03], [0.026, 0.08, 0.02]), // buttpad
        ],
      };
    case 'awp':
      return {
        muzzleX: wx, muzzleY: wy + 0.025, muzzleZ: -1.04,
        metal: [
          p(gun, [wx, wy + 0.028, -0.29], [0.048, 0.046, 0.26]), // receiver
          p(steel, [wx + 0.032, wy + 0.026, -0.22], [0.038, 0.012, 0.014]), // bolt
          p(gun, [wx, wy + 0.026, -0.68], [0.028, 0.58, 0.028], 'cyl', [Math.PI / 2, 0, 0]), // long barrel
          p(dark, [wx, wy + 0.026, -0.99], [0.042, 0.036, 0.082]), // muzzle brake
          p(dark, [wx, wy - 0.072, -0.33], [0.036, 0.075, 0.088]), // box mag
          // Sniper scope + bells + mounts
          p(dark, [wx, wy + 0.084, -0.31], [0.038, 0.28, 0.038], 'cyl', [Math.PI / 2, 0, 0]),
          p(gun, [wx, wy + 0.084, -0.47], [0.056, 0.09, 0.056], 'cyl', [Math.PI / 2, 0, 0]),
          p(gun, [wx, wy + 0.084, -0.155], [0.046, 0.06, 0.046], 'cyl', [Math.PI / 2, 0, 0]),
          p(dark, [wx, wy + 0.058, -0.38], [0.032, 0.03, 0.024]),
          p(dark, [wx, wy + 0.058, -0.23], [0.032, 0.03, 0.024]),
          // Folded bipod
          p(dark, [wx - 0.02, wy - 0.042, -0.58], [0.014, 0.16, 0.014], 'cyl', [Math.PI / 2, 0, 0]),
          p(dark, [wx + 0.02, wy - 0.042, -0.58], [0.014, 0.16, 0.014], 'cyl', [Math.PI / 2, 0, 0]),
        ],
        gear: [
          p(olive, [wx, wy - 0.012, -0.36], [0.052, 0.062, 0.56]), // chassis
          p(olive, [wx, wy - 0.028, -0.05], [0.048, 0.095, 0.22]), // buttstock
          p(dark, [wx, wy + 0.028, -0.06], [0.046, 0.024, 0.12]), // cheek riser
          p(dark, [wx, wy - 0.03, 0.065], [0.05, 0.105, 0.02]), // recoil pad
          p(olive, [wx, wy - 0.068, -0.20], [0.038, 0.085, 0.048], 'box', [-0.24, 0, 0]),
        ],
      };
    case 'ak47':
    default:
      return {
        muzzleX: wx, muzzleY: wy + 0.01, muzzleZ: -0.84,
        metal: [
          p(gun, [wx, wy + 0.008, -0.29], [0.05, 0.064, 0.29]), // receiver
          p(0x323842, [wx, wy + 0.044, -0.28], [0.042, 0.022, 0.25]), // dust cover
          p(steel, [wx + 0.022, wy + 0.026, -0.31], [0.018, 0.016, 0.085]), // bolt
          p(gun, [wx, wy + 0.036, -0.58], [0.02, 0.16, 0.02], 'cyl', [Math.PI / 2, 0, 0]), // gas tube
          p(gun, [wx, wy + 0.008, -0.66], [0.024, 0.30, 0.024], 'cyl', [Math.PI / 2, 0, 0]), // barrel
          p(dark, [wx, wy + 0.028, -0.76], [0.022, 0.048, 0.026]), // front sight
          p(dark, [wx, wy + 0.008, -0.81], [0.03, 0.048, 0.03], 'cyl', [Math.PI / 2, 0, 0]), // brake
          // Curved banana magazine (2 angled segments)
          p(dark, [wx, wy - 0.062, -0.35], [0.03, 0.095, 0.058], 'box', [0.22, 0, 0]),
          p(dark, [wx, wy - 0.138, -0.382], [0.03, 0.088, 0.056], 'box', [0.5, 0, 0]),
        ],
        gear: [
          p(wood, [wx, wy + 0.002, -0.49], [0.05, 0.048, 0.17]), // lower handguard
          p(wood, [wx, wy + 0.038, -0.485], [0.04, 0.024, 0.15]), // upper handguard
          p(wood, [wx, wy - 0.024, -0.06], [0.04, 0.078, 0.22], 'box', [0.14, 0, 0]), // stock
          p(dark, [wx, wy - 0.04, 0.052], [0.042, 0.09, 0.016]), // buttplate
          p(wood, [wx, wy - 0.068, -0.205], [0.036, 0.095, 0.046], 'box', [-0.28, 0, 0]), // grip
        ],
      };
  }
}

export class AgentRig {
  public readonly root = new THREE.Group();
  private body = pivot(this.root);
  private torso = pivot(this.body, 0, 0.84);
  private arms = pivot(this.torso, 0, 0.54);
  private hand = pivot(this.arms, -0.24, -0.01, 0);
  private head = pivot(this.torso, 0, 0.735);
  private thighs = [-1, 1].map(side => pivot(this.body, side * 0.115, 0.84));
  private knees = this.thighs.map(leg => pivot(leg, 0, -0.42));
  private zones = pivot(this.root);
  public hitMeshes: THREE.Mesh[] = [];
  public helmet: THREE.Mesh;
  public pack: THREE.Mesh;
  private glint: THREE.Mesh;
  private phase = 0;
  private stride = 0;
  public crouch = 0;
  private fallen = 0;

  constructor(assets: AgentKit, id: string, team: Team, weapon: WeaponId, armored: boolean) {
    const contact = new THREE.Mesh(assets.shadowGeo, assets.shadow);
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.036;
    this.root.add(contact);

    const ct = team === 'CT';
    const parsedSlot = Number(id.match(/(\d+)$/)?.[1] ?? 0);
    const variant = Number.isFinite(parsedSlot) ? parsedSlot % 4 : 0;
    const ctJackets = [0x4c76a6, 0x456b97, 0x557fa8, 0x3d668f];
    const tJackets = [0xb38350, 0xa97645, 0xbd8e5f, 0x9d7148];
    const ctPants = [0x335073, 0x304a69, 0x38577a, 0x2b4561];
    const tPants = [0x4b3f33, 0x463a30, 0x544439, 0x40372e];
    const ctPouches = [0x355175, 0x31496a, 0x3a5a7c, 0x2e4563];
    const tPouches = [0x6b5138, 0x614832, 0x765b3e, 0x5d472f];
    const cloth: MatKind = ct ? 'clothCT' : 'clothT';

    // High-contrast, cohesive team palettes tuned to pop against de_outpost sandstone
    const jacket = ct ? ctJackets[variant] : tJackets[variant];
    const pants = ct ? ctPants[variant] : tPants[variant];
    const vest = ct ? 0x1b2d45 : 0x2b221b;      // Plate carrier / chest rig
    const pouch = ct ? ctPouches[variant] : tPouches[variant]; // Pouches, straps & pads
    const armor = ct ? 0x233a57 : 0x3f3227;     // Hard pads / helmet shell
    const scarf = ct ? 0x202936 : 0xb88f5d;     // CT dark gaiter vs T woven sand shemagh
    const scarfDark = ct ? 0x141b24 : 0x3d2e20; // Scarf fold / weave accent
    const trim = ct ? 0x52ccff : 0xff962e;      // Instant-read team IFF accent
    const visor = ct ? 0x44c8ff : 0xff9f38;     // Reflective ballistic goggles / sunglasses
    const rubber = 0x15181d;
    const boot = ct ? 0x171b22 : 0x362a1f;
    const metal = 0x7b8694;
    const darkMetal = 0x282e37;
    const skinWrap = 0x6e503b; // T rolled-sleeve tactical forearm wrap/tone

    const add = (parent: THREE.Group, key: string, parts: Part[], mat: MatKind) =>
      assets.joint(parent, `${team}_v${variant}_${key}`, parts, mat);

    // ---- 1. TORSO: Pelvis, V-tapered Combat Shirt, Neck & Collar/Shemagh ----
    add(this.torso, 'torso_cloth', [
      p(pants, [0, 0.035, 0], [0.355, 0.14, 0.22]),                  // pelvis
      p(jacket, [0, 0.19, 0], [0.36, 0.23, 0.225]),                  // athletic waist
      p(jacket, [0, 0.415, 0], [0.45, 0.32, 0.255]),                 // broad chest
      p(jacket, [0, 0.555, 0], [0.47, 0.125, 0.23], 'oval'),         // trapezius/shoulder yoke
    ], cloth);

    const torsoGear: Part[] = [
      // Neck & collar / layered desert shemagh (grounded, zero thin-neck gap)
      p(rubber, [0, 0.625, -0.005], [0.155, 0.14, 0.155], 'cyl'),
      ...(ct ? [
        p(scarf, [0, 0.615, -0.004], [0.215, 0.105, 0.215], 'cyl'),
        p(scarfDark, [0, 0.585, -0.004], [0.285, 0.075, 0.245], 'oval'),
      ] : [
        p(scarf, [0, 0.605, -0.004], [0.305, 0.105, 0.27], 'oval', [0.08, 0, 0]),
        p(scarfDark, [0, 0.635, -0.006], [0.255, 0.08, 0.24], 'oval', [-0.06, 0, 0.05]),
        p(scarf, [0, 0.555, -0.095], [0.20, 0.095, 0.11], 'oval', [0.35, 0, 0]), // draped front fold
        p(scarfDark, [0, 0.535, -0.128], [0.14, 0.045, 0.045], 'oval', [0.25, 0, 0]),
      ]),

      // Padded tactical battle belt & waist pouches
      p(rubber, [0, 0.095, 0], [0.39, 0.068, 0.25]),
      p(pouch, [-0.195, 0.095, -0.055], [0.065, 0.11, 0.085]),       // left mag pouch
      p(pouch, [-0.195, 0.095, 0.045], [0.075, 0.125, 0.095]),       // left utility pouch
      p(pouch, [0.198, 0.095, 0.03], [0.078, 0.13, 0.11]),           // right IFAK pouch
      p(vest, [0, 0.075, 0.145], [0.18, 0.125, 0.075]),              // rear dump pouch

      // Modular plate carrier (front & rear beveled SAPI plates + cummerbund)
      p(vest, [0, 0.355, -0.112], [0.34, 0.31, 0.075]),
      p(vest, [0, 0.495, -0.108], [0.245, 0.10, 0.07]),
      p(vest, [0, 0.37, 0.112], [0.34, 0.33, 0.075]),
      p(vest, [0, 0.505, 0.108], [0.245, 0.09, 0.068]),
      p(armor, [-0.198, 0.30, 0], [0.052, 0.155, 0.25]),             // left cummerbund
      p(armor, [0.198, 0.30, 0], [0.052, 0.155, 0.25]),              // right cummerbund

      // Upper chest admin pouch
      p(pouch, [0, 0.445, -0.155], [0.20, 0.088, 0.032]),

      // Padded shoulder straps
      p(pouch, [-0.13, 0.555, -0.005], [0.068, 0.058, 0.255]),
      p(pouch, [0.13, 0.555, -0.005], [0.068, 0.058, 0.255]),
      p(rubber, [-0.13, 0.52, -0.128], [0.062, 0.09, 0.035], 'box', [-0.35, 0, 0]),
      p(rubber, [0.13, 0.52, -0.128], [0.062, 0.09, 0.035], 'box', [-0.35, 0, 0]),

      // Left-chest tactical radio pouch
      p(rubber, [-0.145, 0.465, -0.152], [0.062, 0.115, 0.048]),

      // Diagonal sling / harness detail on T
      ...(!ct ? [
        p(rubber, [0.02, 0.39, -0.152], [0.036, 0.38, 0.02], 'box', [0, 0, -0.52]),
      ] : []),
    ];

    // Horizontal MOLLE webbing bars on chest & cummerbund
    for (let r = 0; r < 3; r++) {
      torsoGear.push(p(pouch, [0, 0.39 + r * 0.032, -0.148], [0.29 - r * 0.02, 0.014, 0.012]));
      for (const s of [-1, 1]) {
        torsoGear.push(p(pouch, [s * 0.224, 0.265 + r * 0.036, 0], [0.012, 0.014, 0.21]));
      }
    }

    // 3 front rifle magazine pouches + retention flaps + protruding mag tops
    for (let i = -1; i <= 1; i++) {
      const mx = i * 0.098;
      torsoGear.push(
        p(pouch, [mx, 0.285, -0.168], [0.082, 0.155, 0.058]),
        p(rubber, [mx, 0.315, -0.198], [0.076, 0.024, 0.014]),
        p(ct ? darkMetal : 0x4b3524, [mx, 0.372, -0.166], [0.064, 0.042, 0.036])
      );
    }

    // Back pack (distinct silhouette per team!)
    if (ct) {
      torsoGear.push(
        p(armor, [0, 0.395, 0.188], [0.275, 0.33, 0.105]),           // modular assault/hydration pack
        p(pouch, [0, 0.31, 0.242], [0.23, 0.135, 0.036]),            // lower zip pocket
        p(rubber, [-0.085, 0.395, 0.242], [0.026, 0.335, 0.016]),    // vertical straps
        p(rubber, [0.085, 0.395, 0.242], [0.026, 0.335, 0.016]),
        p(rubber, [0, 0.57, 0.185], [0.11, 0.028, 0.026])            // drag handle
      );
    } else {
      torsoGear.push(
        p(pouch, [0, 0.415, 0.19], [0.29, 0.285, 0.112]),            // desert field rucksack
        p(vest, [0, 0.515, 0.205], [0.298, 0.095, 0.118]),           // top flap
        p(rubber, [-0.09, 0.42, 0.248], [0.028, 0.28, 0.016]),
        p(rubber, [0.09, 0.42, 0.248], [0.028, 0.28, 0.016]),
        p(scarf, [0, 0.235, 0.192], [0.092, 0.30, 0.092], 'cyl', [0, 0, Math.PI / 2]), // rolled bedroll
        p(rubber, [-0.09, 0.235, 0.192], [0.098, 0.024, 0.098], 'cyl', [0, 0, Math.PI / 2]),
        p(rubber, [0.09, 0.235, 0.192], [0.098, 0.024, 0.098], 'cyl', [0, 0, Math.PI / 2])
      );
    }
    add(this.torso, 'torso_gear', torsoGear, 'gear');

    // Metallic hardware: Cobra belt buckle, strap buckles, radio antenna, side canisters
    add(this.torso, 'torso_metal', [
      p(metal, [0, 0.095, -0.128], [0.068, 0.048, 0.02]),            // belt buckle
      p(metal, [-0.13, 0.505, -0.148], [0.048, 0.026, 0.018]),       // left strap buckle
      p(metal, [0.13, 0.505, -0.148], [0.048, 0.026, 0.018]),        // right strap buckle
      p(darkMetal, [-0.158, 0.64, -0.142], [0.012, 0.24, 0.012], 'cyl', [-0.08, 0, 0.05]), // whip antenna
      p(metal, [0.145, 0.435, -0.158], [0.042, 0.095, 0.042], 'cyl'), // flash/smoke canister
      p(darkMetal, [0.145, 0.488, -0.158], [0.022, 0.02, 0.022], 'cyl'),
      p(metal, [0.12, 0.095, -0.128], [0.026, 0.042, 0.018]),        // carabiner
    ], 'metal');

    // High-visibility team IFF patches (front chest, shoulder tabs, rear backpack)
    add(this.torso, 'torso_iff', [
      p(trim, [0, 0.452, -0.173], [0.125, 0.032, 0.008]),            // front chest IFF
      p(trim, [-0.13, 0.555, -0.126], [0.048, 0.018, 0.01]),
      p(trim, [0.13, 0.555, -0.126], [0.048, 0.018, 0.01]),
      p(trim, [0, ct ? 0.475 : 0.485, ct ? 0.244 : 0.266], [0.19, 0.038, 0.01]), // rear IFF bar
      p(trim, [0, 0.432, ct ? 0.244 : 0.252], [0.11, 0.016, 0.008]),
    ], 'optic');

    // C4 Carrier Pack (visible only on the round's assigned T bomb carrier)
    this.pack = add(this.torso, 'c4_pack', [
      p(0xf59e0b, [0, 0.39, 0.285], [0.245, 0.195, 0.072]),          // amber hazard harness frame
      p(0x4b4334, [-0.055, 0.39, 0.305], [0.095, 0.16, 0.055]),      // C4 brick L
      p(0x4b4334, [0.055, 0.39, 0.305], [0.095, 0.16, 0.055]),       // C4 brick R
      p(rubber, [0, 0.39, 0.334], [0.145, 0.095, 0.02]),             // keypad housing
      p(0x9ca3af, [0, 0.375, 0.345], [0.105, 0.048, 0.008]),         // keypad buttons
      p(0xff2e24, [0.045, 0.418, 0.346], [0.032, 0.022, 0.014]),     // bright red LED beacon
      p(rubber, [0, 0.39, 0.285], [0.26, 0.03, 0.082]),              // cinch strap
    ], 'gear');

    // ---- 2. HEAD: Sculpted Balaclava, Goggles/Glasses, Hood (T) & Ballistic Helmet ----
    add(this.head, 'head_base', [
      p(rubber, [0, 0.022, 0.0], [0.215, 0.245, 0.235], 'oval'),     // cranium
      p(0x1f232a, [0, -0.052, -0.022], [0.168, 0.135, 0.185], 'oval'), // jaw / balaclava
      p(0x252a32, [0, -0.012, -0.108], [0.042, 0.052, 0.045], 'oval'), // nose bridge
      // Eyewear frame & wraparound strap
      p(rubber, [0, 0.028, -0.098], [0.218, ct ? 0.078 : 0.058, 0.068]),
      p(rubber, [0, 0.028, 0.004], [0.224, 0.032, 0.242], 'oval'),
      ...(!ct ? [
        // Sleek T desert tactical headband / lower hood wrap (stays even if helmet breaks)
        p(scarfDark, [0, 0.082, 0.005], [0.226, 0.052, 0.245], 'oval'),
        p(rubber, [-0.112, 0.005, 0.008], [0.052, 0.032, 0.052], 'cyl', [0, 0, Math.PI / 2]),
      ] : [
        // CT subtle earpiece (visible when unhelmeted in pistol round)
        p(darkMetal, [-0.112, 0.008, 0.006], [0.062, 0.034, 0.062], 'cyl', [0, 0, Math.PI / 2]),
      ]),
    ], 'gear');

    if (!ct) {
      // Sleek fitted T tactical hood draping smoothly into the shemagh collar
      add(this.head, 't_hood', [
        p(jacket, [0, 0.042, 0.028], [0.248, 0.248, 0.245], 'oval'),
        p(jacket, [0, 0.108, -0.016], [0.238, 0.095, 0.215], 'oval', [0.14, 0, 0]),
        p(jacket, [0, -0.035, 0.048], [0.242, 0.145, 0.195], 'oval', [-0.22, 0, 0]),
      ], cloth);
    }

    // Reflective visor / tactical wraparound sunglasses
    add(this.head, 'head_visor', ct ? [
      p(visor, [0, 0.028, -0.116], [0.202, 0.06, 0.048], 'oval'),
      p(0xdff6ff, [-0.042, 0.042, -0.138], [0.062, 0.01, 0.008], 'box', [0, 0.12, -0.12]),
    ] : [
      p(visor, [0, 0.028, -0.114], [0.196, 0.048, 0.046], 'oval'),
      p(0xfff0c4, [-0.045, 0.038, -0.135], [0.048, 0.008, 0.006], 'box', [0, 0.16, -0.1]),
    ], 'optic');

    // Ballistic Helmet (toggled by armor state; shatters when helmet breaks!)
    this.helmet = add(this.head, 'helmet', ct ? [
      // CT FAST high-cut ballistic helmet + cover + ARC rails + NVG shroud + ComTac headset + mic
      p(armor, [0, 0.088, 0.006], [0.268, 0.19, 0.292], 'oval'),
      p(pouch, [0, 0.138, 0.006], [0.13, 0.075, 0.21], 'oval'),      // crown velcro panel
      p(rubber, [0, 0.056, 0.012], [0.272, 0.028, 0.296], 'oval'),   // helmet rim band
      p(darkMetal, [0, 0.098, -0.136], [0.076, 0.062, 0.038]),       // NVG shroud
      p(metal, [-0.036, 0.138, -0.156], [0.036, 0.068, 0.036], 'cyl', [Math.PI / 2 - 0.55, 0, 0]), // folded NVG L
      p(metal, [0.036, 0.138, -0.156], [0.036, 0.068, 0.036], 'cyl', [Math.PI / 2 - 0.55, 0, 0]),  // folded NVG R
      p(darkMetal, [-0.132, 0.068, 0.005], [0.024, 0.036, 0.15]),    // ARC rail L
      p(darkMetal, [0.132, 0.068, 0.005], [0.024, 0.036, 0.15]),     // ARC rail R
      p(rubber, [-0.136, 0.008, 0.008], [0.048, 0.092, 0.082], 'oval'), // ComTac cup L
      p(rubber, [0.136, 0.008, 0.008], [0.048, 0.092, 0.082], 'oval'),  // ComTac cup R
      p(darkMetal, [-0.088, -0.042, -0.088], [0.012, 0.012, 0.125], 'box', [0.2, 0.55, 0]), // boom mic
      p(pouch, [0, 0.068, 0.145], [0.11, 0.068, 0.038]),             // rear counterweight pouch
      p(trim, [0, 0.072, 0.166], [0.062, 0.02, 0.008]),              // rear cyan IFF strobe
    ] : [
      // T rugged armored desert-raider helmet cap + brow band + comms headset + amber patch
      p(0x3a3228, [0, 0.105, 0.008], [0.272, 0.165, 0.288], 'oval'),
      p(pouch, [0, 0.075, -0.005], [0.276, 0.036, 0.292], 'oval'),
      p(darkMetal, [0, 0.108, -0.132], [0.068, 0.046, 0.032]),       // front mount plate
      p(rubber, [-0.136, 0.015, 0.01], [0.042, 0.082, 0.074], 'oval'),
      p(rubber, [0.136, 0.015, 0.01], [0.042, 0.082, 0.074], 'oval'),
      p(trim, [0, 0.082, 0.15], [0.068, 0.022, 0.01]),               // rear amber IFF strip
    ], 'gear');
    this.helmet.visible = armored;

    // ---- 3. ARMS: Connected Shoulder -> Elbow -> Forearm -> Hard-Knuckle Glove ----
    const isPistol = weapon === 'glock18' || weapon === 'deagle';
    const rShoulder: Triple = [0.24, -0.01, 0];
    const rElbow: Triple = isPistol ? [0.22, -0.12, -0.16] : [0.255, -0.19, -0.085];
    const rWrist: Triple = isPistol ? [0.078, -0.095, -0.31] : [0.115, -0.115, -0.225];
    const rHand: Triple = isPistol ? [0.062, -0.095, -0.34] : [0.098, -0.112, -0.25];

    // Left arm in `this.hand` local space (origin = left shoulder [-0.24, -0.01, 0])
    const lShoulder: Triple = [0, 0, 0];
    const lElbow: Triple = isPistol ? [0.03, -0.12, -0.17] : [0.01, -0.185, -0.15];
    const lWrist: Triple = isPistol ? [0.265, -0.095, -0.315] : [0.30, -0.088, -0.425];
    const lHand: Triple = isPistol ? [0.285, -0.095, -0.345] : [0.322, -0.082, -0.46];

    const poseKey = isPistol ? 'pistol' : 'rifle';

    // Right arm cloth & shoulder pauldron
    add(this.arms, `r_arm_cloth_${poseKey}`, [
      p(jacket, rShoulder, [0.145, 0.145, 0.145], 'oval'),
      limb(jacket, rShoulder, rElbow, 0.132, 0.132, 'taper'),
      ...(ct ? [limb(jacket, rElbow, rWrist, 0.108, 0.108, 'taper')] : []),
    ], cloth);
    add(this.arms, `r_arm_gear_${poseKey}`, [
      // Armored deltoid/shoulder pad (snug over shoulder)
      p(armor, [0.268, -0.028, 0], [0.054, 0.138, 0.138], 'box', [0, 0, 0.18]),
      // Elbow pad
      p(rubber, rElbow, [0.105, 0.105, 0.098], 'oval'),
      // T rolled sleeve cuff + wrapped forearm
      ...(!ct ? [
        p(pouch, [rElbow[0], rElbow[1] + 0.02, rElbow[2] + 0.01], [0.126, 0.052, 0.126], 'oval'),
        limb(skinWrap, rElbow, rWrist, 0.096, 0.096, 'taper'),
      ] : []),
      // Wrist cuff & hard-knuckle glove
      p(armor, rWrist, [0.092, 0.092, 0.068], 'oval'),
      p(rubber, rHand, [0.088, 0.088, 0.102], 'box'),
      p(darkMetal, [rHand[0] + 0.032, rHand[1] + 0.01, rHand[2]], [0.026, 0.062, 0.068]),
    ], 'gear');
    // Right shoulder team IFF chevron/patch
    add(this.arms, 'r_arm_iff', [
      p(trim, [0.296, -0.018, 0], [0.012, 0.036, 0.095], 'box', [0, 0, 0.18]),
      p(trim, [0.289, -0.056, 0], [0.012, 0.016, 0.072], 'box', [0, 0, 0.18]),
    ], 'optic');

    // Left support arm (parented to `this.hand` for smooth reload animation)
    add(this.hand, `l_arm_cloth_${poseKey}`, [
      p(jacket, lShoulder, [0.145, 0.145, 0.145], 'oval'),
      limb(jacket, lShoulder, lElbow, 0.132, 0.132, 'taper'),
      ...(ct ? [limb(jacket, lElbow, lWrist, 0.108, 0.108, 'taper')] : []),
    ], cloth);
    add(this.hand, `l_arm_gear_${poseKey}`, [
      p(armor, [-0.028, -0.018, 0], [0.054, 0.138, 0.138], 'box', [0, 0, -0.18]),
      p(rubber, lElbow, [0.105, 0.105, 0.098], 'oval'),
      ...(!ct ? [
        p(pouch, [lElbow[0], lElbow[1] + 0.02, lElbow[2] + 0.01], [0.126, 0.052, 0.126], 'oval'),
        limb(skinWrap, lElbow, lWrist, 0.096, 0.096, 'taper'),
      ] : []),
      p(armor, lWrist, [0.096, 0.096, 0.072], 'oval'),
      p(rubber, lHand, [0.09, 0.088, 0.105], 'box'),
      p(darkMetal, [lHand[0] - 0.032, lHand[1] + 0.008, lHand[2]], [0.026, 0.062, 0.068]),
    ], 'gear');
    add(this.hand, 'l_arm_iff', [
      p(trim, [-0.056, -0.008, 0], [0.012, 0.036, 0.095], 'box', [0, 0, -0.18]),
      p(trim, [-0.049, -0.046, 0], [0.012, 0.016, 0.072], 'box', [0, 0, -0.18]),
    ], 'optic');

    // ---- 4. THIRD-PERSON WEAPON (distinct silhouette per WeaponId) ----
    const wp = buildThirdPersonWeapon(weapon);
    assets.joint(this.arms, `wp_metal_${weapon}`, wp.metal, 'metal');
    assets.joint(this.arms, `wp_gear_${weapon}`, wp.gear, 'gear');
    this.glint = new THREE.Mesh(assets.glintGeo, assets.glint);
    this.glint.position.set(wp.muzzleX, wp.muzzleY, wp.muzzleZ);
    this.glint.visible = false;
    this.arms.add(this.glint);

    // ---- 5. LEGS: Tapered Thighs, Cargo Pockets, Holster, Knee Pads, Combat Boots ----
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const tag = i === 0 ? 'L' : 'R';
      add(this.thighs[i], `thigh_cloth_${tag}`, [
        p(pants, [0, -0.01, 0], [0.185, 0.14, 0.195], 'oval'),        // hip joint cap
        p(pants, [0, -0.21, 0], [0.188, 0.41, 0.198], 'taper'),       // tapered thigh
        p(pants, [side * 0.092, -0.21, 0.015], [0.045, 0.155, 0.135]), // cargo pocket
        p(pants, [side * 0.098, -0.14, 0.015], [0.05, 0.036, 0.142]),  // pocket flap
      ], cloth);

      add(this.thighs[i], `thigh_gear_${tag}`, side === 1 ? [
        // Right-thigh drop-leg holster + twin straps + sidearm grip
        p(rubber, [0, -0.16, 0], [0.192, 0.028, 0.202], 'cyl'),
        p(rubber, [0, -0.27, 0], [0.178, 0.028, 0.188], 'cyl'),
        p(armor, [0.112, -0.21, -0.01], [0.048, 0.19, 0.105]),
        p(darkMetal, [0.118, -0.11, -0.025], [0.032, 0.065, 0.052], 'box', [-0.3, 0, 0]),
        p(rubber, [0.098, -0.06, -0.01], [0.024, 0.14, 0.038]),
      ] : [
        // Left-thigh strapped utility pouch
        p(rubber, [0, -0.22, 0], [0.186, 0.028, 0.196], 'cyl'),
        p(pouch, [-0.112, -0.22, -0.01], [0.052, 0.135, 0.098]),
        p(rubber, [-0.125, -0.185, -0.01], [0.032, 0.024, 0.088]),
      ], 'gear');

      add(this.knees[i], 'shin_cloth', [
        p(pants, [0, -0.145, 0.005], [0.152, 0.27, 0.162], 'taper'),  // tapered calf
        p(pants, [0, -0.265, 0.004], [0.142, 0.055, 0.148], 'oval'),  // bloused cuff
      ], cloth);

      add(this.knees[i], 'shin_gear', [
        // Articulated hard-shell knee pad + strap
        p(rubber, [0, -0.01, 0], [0.154, 0.045, 0.164], 'cyl'),
        p(pouch, [0, -0.008, -0.078], [0.128, 0.135, 0.048]),
        p(armor, [0, -0.008, -0.098], [0.104, 0.092, 0.032], 'box', [0.08, 0, 0]),
        // Laced tactical combat boot (sole rests flush at y = -0.42 -> world 0.00)
        p(boot, [0, -0.325, 0.006], [0.126, 0.125, 0.142], 'cyl'),    // ankle shaft
        p(pouch, [0, -0.315, -0.056], [0.072, 0.10, 0.042], 'box', [0.22, 0, 0]), // lace tongue
        p(boot, [0, -0.365, 0.042], [0.128, 0.076, 0.095]),           // heel counter
        p(boot, [0, -0.368, -0.052], [0.128, 0.072, 0.165], 'box', [0.08, 0, 0]), // vamp/toe box
        p(rubber, [0, -0.374, -0.118], [0.122, 0.056, 0.068], 'oval'), // rubber toe cap
        p(rubber, [0, -0.404, -0.024], [0.136, 0.032, 0.272]),        // lugged outsole
      ], 'gear');
    }

    // ---- 6. HITBOXES (preserved identically for CS2 damage multipliers) ----
    const box = (hitZone: HitZone, center: Triple, size: Triple) => {
      const mesh = new THREE.Mesh(assets.collider, assets.invisible);
      mesh.position.set(...center);
      mesh.scale.set(...size);
      mesh.userData = { botId: id, hitZone };
      this.hitMeshes.push(mesh);
      this.zones.add(mesh);
    };
    box('head', [0, 1.65, 0], [0.30, 0.34, 0.31]);
    box('chest', [0, 1.28, 0], [0.47, 0.4, 0.34]);
    box('stomach', [0, 0.945, 0], [0.43, 0.27, 0.27]);
    for (const side of [-1, 1]) {
      box('leg', [side * 0.12, 0.405, 0], [0.202, 0.81, 0.225]);
      box('arm', [side * 0.313, 1.235, -0.06], [0.15, 0.425, 0.203]);
    }
  }

  public animate(dt: number, speed: number, low: boolean, progress: number, flash: number, alive: boolean) {
    const ease = 1 - Math.exp(-11 * dt);
    this.crouch += (Number(low) - this.crouch) * ease;
    this.stride += (Math.min(1, speed / 3.7) - this.stride) * ease;
    this.phase += dt * (2.2 + this.stride * 10);
    const wave = Math.sin(this.phase);
    const y = 0.84 - this.crouch * 0.34 - 0.042 * this.stride * Math.abs(wave);
    this.zones.scale.y = 1 - 0.245 * this.crouch;
    this.torso.position.y = y + wave * 0.006;
    this.torso.rotation.x = -0.22 * this.crouch - 0.065 * this.stride;
    this.torso.rotation.y = wave * this.stride * 0.065;
    this.torso.rotation.z = wave * this.stride * 0.022;
    this.head.rotation.x = -this.torso.rotation.x + wave * 0.01;
    this.head.rotation.y = -this.torso.rotation.y * 0.55;
    const reloadArc = progress > 0 ? Math.sin(progress * Math.PI) : 0;
    this.arms.rotation.x = -this.torso.rotation.x * 0.65 + 0.095 * flash - reloadArc * 0.38;
    this.arms.rotation.z = reloadArc * 0.22;
    this.hand.rotation.x = -reloadArc * 0.58;
    this.hand.rotation.y = reloadArc * 0.32;
    this.glint.visible = alive && flash > 0.15;
    this.glint.scale.set(flash, flash, flash * 1.53);
    for (let i = 0; i < 2; i++) {
      const swing = (i ? -wave : wave) * this.stride * 0.52;
      this.thighs[i].position.y = y;
      this.thighs[i].rotation.x = this.crouch * 1.12 + swing;
      this.knees[i].rotation.x = -this.crouch * 1.82 - Math.max(0, swing) * 0.78;
    }
    if (!alive) {
      this.fallen = Math.min(1, this.fallen + dt * 2.45);
      this.body.rotation.x = this.fallen * 1.54;
      this.body.position.y = this.fallen * 0.14;
    }
  }
}
