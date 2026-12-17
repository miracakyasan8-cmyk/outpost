import * as THREE from 'three';
import type { SkinDefinition } from '../progression/skinCatalog';
import { SkinGenerator } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';

/** Small, low-power interactive viewer for the same weapon rig used in matches. */
export class SkinPreviewScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.02, 20);
  private readonly orbit = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly item: THREE.Object3D;
  private readonly skins = new SkinGenerator();
  private readonly resizeObserver: ResizeObserver;
  private frame = 0;
  private lastFrame = 0;
  private distance = 1.8;
  private yaw = -0.2;
  private pitch = 0.16;
  private drag: { x: number; y: number } | null = null;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, skin: SkinDefinition) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);

    this.scene.add(new THREE.HemisphereLight(0xdcecff, 0x514435, 1.75));
    const key = new THREE.DirectionalLight(0xffedcf, 3.2);
    key.position.set(2.5, 3.4, 3.2);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8bc9ff, 2.1);
    fill.position.set(-3, 1.5, -2);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(skin.colors[2], 1.1);
    rim.position.set(0, -1.3, -3);
    this.scene.add(rim);

    const materials = this.skins.getMaterialSet(skin.weapon, skin.id);
    this.item = WeaponViewModel.displayItem(skin.weapon, materials, skin.id);
    this.model.add(this.item);
    const bounds = new THREE.Box3().setFromObject(this.model, true);
    const center = bounds.getCenter(new THREE.Vector3());
    this.model.position.sub(center);
    const radius = Math.max(0.25, bounds.getBoundingSphere(new THREE.Sphere()).radius);
    this.distance = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * 1.12;
    this.camera.position.set(0, 0, this.distance);
    this.camera.lookAt(0, 0, 0);
    this.orbit.add(this.model);
    this.scene.add(this.orbit);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.render);
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    this.drag = { x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    if (!this.drag) return;
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    this.drag = { x: event.clientX, y: event.clientY };
    this.yaw += dx * 0.009;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.006, -0.72, 0.72);
  };

  private readonly onPointerUp = () => { this.drag = null; };

  private readonly onWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.zoomBy(event.deltaY > 0 ? 0.12 : -0.12);
  };

  private readonly resize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private readonly render = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.render);
    if (now - this.lastFrame < 32) return;
    this.lastFrame = now;
    this.yaw += this.drag ? 0 : 0.0018;
    this.orbit.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    WeaponViewModel.animateAddon(this.item, now * 0.001);
    this.renderer.render(this.scene, this.camera);
  };

  public zoomBy(amount: number): void {
    const min = this.distance * 0.62;
    const max = this.distance * 1.72;
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z + amount, min, max);
  }

  public resetView(): void {
    this.yaw = -0.2;
    this.pitch = 0.16;
    this.camera.position.z = this.distance;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    const owned = new Set<THREE.Material>();
    this.item.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        if (node.userData.rigMat || node.userData.ownMaterial) {
          const material = node.material;
          (Array.isArray(material) ? material : [material]).forEach(mat => owned.add(mat));
        }
      }
    });
    owned.forEach(material => material.dispose());
    this.skins.dispose();
    this.renderer.dispose();
  }
}
