import * as THREE from 'three';
import type { SkinVariant, WeaponId } from '../types';
import { SkinGenerator } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';

/**
 * Shared single-context offscreen 3D weapon thumbnail renderer.
 * Renders real 3D weapon rigs (including high-rarity custom geometry) lazily on demand.
 */
class ItemThumbnailCache {
  private cache = new Map<string, string>();
  private skins = new SkinGenerator();
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 12);
  private failed = false;

  private ensureRenderer(): boolean {
    if (this.failed) return false;
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      this.camera.position.z = 4;
      this.scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x746568, 2.15));
      for (const [x, y, z, color, intensity] of [
        [-2, 3, 4, 0xfff5ec, 2.8],
        [0, 3, -4, 0xa2c9ff, 3.6],
        [1, -3, 1, 0x99c3fc, 0.75],
      ] as const) {
        const key = new THREE.DirectionalLight(color, intensity);
        key.position.set(x, y, z);
        this.scene.add(key);
      }
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  public getCached(weapon: WeaponId, variant: SkinVariant): string | undefined {
    return this.cache.get(`${weapon}:${variant}`);
  }

  public getSwatch(weapon: WeaponId, variant: SkinVariant): string {
    return this.skins.getSwatchUrl(weapon, variant);
  }

  public render(weapon: WeaponId, variant: SkinVariant): string {
    const key = `${weapon}:${variant}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    if (variant === 'default') {
      const staticPath = `./art/items/${weapon}-default.webp`;
      this.cache.set(key, staticPath);
      return staticPath;
    }

    if (!this.ensureRenderer() || !this.renderer) {
      const fallback = this.skins.getSwatchUrl(weapon, variant);
      this.cache.set(key, fallback);
      return fallback;
    }

    const mats = this.skins.getMaterialSet(weapon, variant);
    const skinMaterials = new Set([mats.body, mats.accent, mats.furniture, mats.metal, mats.scope].filter(Boolean));
    const group = new THREE.Group();
    const item = WeaponViewModel.displayItem(weapon, mats, variant);
    WeaponViewModel.animateAddon(item, 0.7);
    group.add(item);
    group.rotation.set(0.22, -0.24, 0.08);
    const bounds = new THREE.Box3().setFromObject(group, true);
    const size = bounds.getSize(new THREE.Vector3()).multiplyScalar(1.08);
    group.position.sub(bounds.getCenter(new THREE.Vector3()));

    const aspect = 280 / 140;
    let w = size.x;
    let h = size.y;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;

    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(280, 140, false);
    this.scene.add(group);
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/webp', 0.86);
    this.scene.remove(group);
    const ownedMats = new Set<THREE.Material>();
    group.traverse(m => {
      if (m instanceof THREE.Mesh) {
        m.geometry.dispose();
        const material = m.material as THREE.Material;
        if (m.userData.ownMaterial || (m.userData.rigMat && !skinMaterials.has(material as typeof mats.body))) {
          ownedMats.add(material);
        }
      }
    });
    ownedMats.forEach(mat => mat.dispose());
    this.skins.evict(weapon, variant);
    this.cache.set(key, url);
    return url;
  }
}

export const itemThumbs = new ItemThumbnailCache();
