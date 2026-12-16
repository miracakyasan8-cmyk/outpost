import * as THREE from 'three';
import { atlas, sky } from './assets';

export function layerAtlas(ctx: CanvasRenderingContext2D, tile: 0 | 1 | 2 | 3, mode: GlobalCompositeOperation = 'source-over', strength = 1) {
  if (!atlas.naturalWidth) return;
  ctx.save();
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = strength;
  ctx.drawImage(atlas, tile % 2 * 512, Math.floor(tile / 2) * 512, 512, 512, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

function nonColorTexture(ctx: CanvasRenderingContext2D) {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function target(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

// Derive seamless tangent normals and pack AO (R) + roughness (G). Keep linear
// data separate from sRGB albedo. Texture clones below reuse the same sources.
function derive(input: THREE.CanvasTexture) {
  const source = input.image as HTMLCanvasElement;
  const { width: w, height: h } = source;
  const data = source.getContext('2d')!.getImageData(0, 0, w, h).data;
  const field = new Float32Array(w * h);
  for (let i = 0; i < field.length; i++) field[i] = (data[4*i] * 0.32 + data[4*i+1] * 0.58 + data[4*i+2] * 0.1) / 255;
  const normal = target(w, h), packed = target(w, h);
  const n = normal.createImageData(w, h), p = packed.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    const a = field[y*w + (x + w - 1) % w], b = field[y*w + (x+1) % w];
    const c = field[((y+h-1)%h)*w+x], d = field[((y+1)%h)*w+x];
    const nx = (a - b) * 2.05, ny = (d - c) * 2.05;
    const length = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
    n.data[k*4] = 127.5 + nx * length;
    n.data[k*4+1] = 127.5 + ny * length;
    n.data[k*4+2] = 127.5 + length;
    n.data[k*4+3] = 255;
    const basin = Math.max(0, (a+b+c+d) * 0.25 - field[k]);
    p.data[k*4] = Math.max(63, 239 - basin * 334 + field[k] * 15);
    p.data[k*4+1] = 247 - field[k] * 48 + Math.min(62, basin * 155);
    p.data[k*4+3] = 255;
  }
  normal.putImageData(n, 0, 0);
  packed.putImageData(p, 0, 0);
  const aux = nonColorTexture(packed);
  aux.channel = 1;
  return { normal: nonColorTexture(normal), aux };
}

export class SurfaceLibrary {
  private maps = new Map<THREE.CanvasTexture, ReturnType<typeof derive>>();
  private shared = new Map<string, THREE.MeshStandardMaterial>();

  public material = (albedo: THREE.CanvasTexture, u = 1, v = 1, roughness = 0.9, metalness = 0.03, color = 0xffffff) => {
    const key = [albedo.id, u, v, roughness, metalness, color].join(':');
    const found = this.shared.get(key);
    if (found) return found;
    let layers = this.maps.get(albedo);
    if (!layers) { layers = derive(albedo); this.maps.set(albedo, layers); }
    const repeat = (source: THREE.Texture) => {
      const t = source.clone();
      t.repeat.set(Math.max(u, 1), Math.max(v, 1));
      t.anisotropy = 4;
      return t;
    };
    const packed = repeat(layers.aux);
    const normal = metalness >= 0.2 ? 0.56 : 0.86;
    const material = new THREE.MeshStandardMaterial({
      color, roughness, metalness, map: repeat(albedo), normalMap: repeat(layers.normal),
      normalScale: new THREE.Vector2(normal, normal), aoMap: packed, roughnessMap: packed,
    });
    this.shared.set(key, material);
    return material;
  };

  public finalize(root: THREE.Object3D) {
    root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const geo = node.geometry;
      if (node.material.aoMap && geo.attributes.uv && !geo.attributes.uv1) geo.setAttribute('uv1', geo.attributes.uv);
    });
  }
}

export function desertSky(scene: THREE.Scene, root: THREE.Group) {
  if (!sky.naturalWidth) {
    scene.background = new THREE.Color(0xa5ceec);
    return;
  }
  const panorama = new THREE.Texture(sky);
  panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.needsUpdate = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(176, 64, 40), new THREE.MeshBasicMaterial({
    map: panorama, side: THREE.BackSide, fog: false, depthWrite: false,
  }));
  dome.position.y = 14;
  dome.rotation.y = 1.43;
  dome.renderOrder = 3;
  root.add(dome);
  const env = target(256, 128);
  env.drawImage(sky, 0, 0, 256, 128);
  const texture = new THREE.CanvasTexture(env.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = texture;
  scene.environmentIntensity = 0.33;
}