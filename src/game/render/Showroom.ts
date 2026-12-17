import * as THREE from 'three';
import type { Team } from '../types';
import type { Finish } from '../progression/catalog';
import { AgentKit, AgentRig } from '../entities/AgentRig';
import { SkinGenerator, type WeaponMaterialSet } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';

/**
 * Main-menu character display. It uses the same AgentRig/AgentKit models as
 * match actors, with a small idle animation and a skinned showcase weapon.
 */
export class Showroom {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly assets = new AgentKit();
  private skins = new SkinGenerator();
  private serial = 0;
  private stop?: () => void;
  private readonly pointer = new THREE.Vector2();
  private readonly element: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.element = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.element.addEventListener('pointermove', this.move, { passive: true });
  }

  private move = (event: PointerEvent) => {
    const bounds = this.element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    this.pointer.set(
      THREE.MathUtils.clamp((event.clientX - bounds.left) / bounds.width - 0.5, -0.5, 0.5),
      THREE.MathUtils.clamp((event.clientY - bounds.top) / bounds.height - 0.5, -0.5, 0.5),
    );
  };

  public async show(team: Team, { weapon, variant }: Finish): Promise<void> {
    const serial = ++this.serial;
    this.stop?.();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(37, 2 / 3, 0.08, 30);
    camera.position.set(1.52, 1.55, 4.45);
    camera.lookAt(0.02, 1.02, 0);

    const hero = new AgentRig(this.assets, 'menu-showcase', team, weapon, true);
    hero.root.position.set(-0.1, 0, 0);
    scene.add(hero.root);

    const materials = this.skins.getMaterialSet(weapon, variant);
    const item = WeaponViewModel.displayItem(weapon, materials, variant);
    item.scale.setScalar(0.96);
    item.position.set(0.32, 1.01, 0.22);
    item.rotation.set(-0.08, -Math.PI / 2 - 0.16, -0.18);
    item.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = false;
        node.receiveShadow = false;
      }
    });
    scene.add(item);

    const hemi = new THREE.HemisphereLight(0xe7f2ff, 0x29221d, 2.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffe0bd, 3.1);
    key.position.set(-2.6, 4.1, 4.3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(team === 'CT' ? 0x56baff : 0xff9a45, 2.0);
    rim.position.set(2.7, 2.5, -2.8);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0x9abce2, 0.9);
    fill.position.set(3, 0.5, 3.5);
    scene.add(fill);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let last = -100;
    let previous = 0;
    let dirty = true;

    const resize = () => {
      const width = this.element.clientWidth;
      const height = this.element.clientHeight;
      if (width <= 0 || height <= 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      dirty = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(this.element);
    resize();

    const render = (time: number) => {
      frame = requestAnimationFrame(render);
      if (time - last < 32 || document.hidden || this.element.clientWidth < 1) return;
      if (reducedMotion && !dirty) return;
      const dt = previous === 0 ? 1 / 30 : Math.min(0.05, (time - previous) / 1000);
      previous = time;
      last = time;
      dirty = false;

      const t = reducedMotion ? 0 : time * 0.001;
      hero.animate(dt, 0, false, 0, 0, true);
      hero.root.rotation.y = Math.PI + (reducedMotion ? 0 : Math.sin(t * 0.48) * 0.055 + this.pointer.x * 0.1);
      camera.position.x = 1.52 + this.pointer.x * 0.12;
      camera.position.y = 1.55 - this.pointer.y * 0.08;
      camera.lookAt(0.02 + this.pointer.x * 0.04, 1.02 - this.pointer.y * 0.025, 0);
      if (!reducedMotion) WeaponViewModel.animateAddon(item, t);
      this.renderer.render(scene, camera);
      if (!this.element.dataset.ready) this.element.dataset.ready = 'true';
    };
    render(performance.now());

    this.stop = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.remove(hero.root, item);
      this.disposeDisplayItem(item, materials);
    };
    // A stale async request must never be allowed to replace a newer selection.
    if (this.serial !== serial) this.stop();
  }

  private disposeDisplayItem(item: THREE.Object3D, shared: WeaponMaterialSet): void {
    const sharedMaterials = new Set<THREE.Material>([
      shared.body,
      shared.accent,
      shared.furniture,
      shared.metal,
      ...(shared.scope ? [shared.scope] : []),
    ]);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    item.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach(material => {
        if (!sharedMaterials.has(material)) materials.add(material);
      });
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
  }

  public dispose(): void {
    this.serial++;
    this.stop?.();
    this.element.removeEventListener('pointermove', this.move);
    this.skins.dispose();
    this.assets.dispose();
    this.renderer.dispose();
  }
}
