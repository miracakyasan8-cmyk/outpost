import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CaseDefinition } from '../progression/catalog';
import { RARITIES, type SkinDefinition } from '../progression/skinCatalog';
import { SkinGenerator } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';

export interface CrateRig {
  root: THREE.Group;
  lidPivot: THREE.Group;
  clasps: THREE.Group[];
  ledMat: THREE.MeshStandardMaterial;
}

/**
 * Builds an articulated 3D military equipment case with beveled armor plating,
 * hinged lid pivot, unlocking clasps, side vents, and status LED strip.
 */
export function buildCrateRig(def: CaseDefinition): CrateRig {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: def.bodyHex,
    metalness: 0.45,
    roughness: 0.46,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: def.trimHex,
    metalness: 0.55,
    roughness: 0.34,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    metalness: 0.72,
    roughness: 0.38,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    metalness: 0.88,
    roughness: 0.25,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    metalness: 0.05,
    roughness: 0.94,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.accent),
    emissive: new THREE.Color(def.accent),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = root,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Main lower armored tub
  add(new RoundedBoxGeometry(1.52, 0.54, 1.02, 3, 0.04), bodyMat, 0, -0.05, 0);
  // Interior velvet/foam bed
  add(new RoundedBoxGeometry(1.38, 0.08, 0.88, 2, 0.02), foamMat, 0, 0.2, 0);
  // Accent bumper belt
  add(new RoundedBoxGeometry(1.56, 0.08, 1.06, 2, 0.02), trimMat, 0, 0.14, 0);

  // Corner armor guards & bolts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(new RoundedBoxGeometry(0.18, 0.58, 0.18, 2, 0.03), darkMat, sx * 0.71, -0.05, sz * 0.46);
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10), steelMat, sx * 0.71, 0.24, sz * 0.46);
    }
    // Side vents & recessed grip handles
    for (let v = -1; v <= 1; v++) {
      add(new RoundedBoxGeometry(0.03, 0.045, 0.42, 1, 0.008), darkMat, sx * 0.77, -0.04 + v * 0.09, 0);
    }
    add(new RoundedBoxGeometry(0.06, 0.06, 0.34, 1, 0.015), darkMat, sx * 0.78, 0.12, 0);
  }

  // Front carrying handle + LED bars
  add(new RoundedBoxGeometry(0.46, 0.06, 0.07, 2, 0.015), darkMat, 0, -0.1, 0.56);
  add(new RoundedBoxGeometry(0.06, 0.12, 0.06, 1, 0.01), steelMat, -0.2, -0.06, 0.53);
  add(new RoundedBoxGeometry(0.06, 0.12, 0.06, 1, 0.01), steelMat, 0.2, -0.06, 0.53);
  add(new RoundedBoxGeometry(0.045, 0.14, 0.025, 1, 0.006), ledMat, -0.34, -0.04, 0.52);
  add(new RoundedBoxGeometry(0.045, 0.14, 0.025, 1, 0.006), ledMat, 0.34, -0.04, 0.52);

  // Front articulated clasps
  const clasps: THREE.Group[] = [];
  for (const cx of [-0.46, 0.46]) {
    const claspPivot = new THREE.Group();
    claspPivot.position.set(cx, 0.18, 0.52);
    add(new RoundedBoxGeometry(0.14, 0.22, 0.055, 2, 0.015), darkMat, 0, 0.01, 0.01, claspPivot);
    add(new RoundedBoxGeometry(0.11, 0.06, 0.07, 1, 0.01), steelMat, 0, -0.06, 0.015, claspPivot);
    root.add(claspPivot);
    clasps.push(claspPivot);
  }

  // Hinged top lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.22, -0.51);
  root.add(lidPivot);

  add(new RoundedBoxGeometry(1.52, 0.22, 1.02, 3, 0.04), bodyMat, 0, 0.11, 0.51, lidPivot);
  add(new RoundedBoxGeometry(1.16, 0.06, 0.72, 2, 0.02), trimMat, 0, 0.21, 0.51, lidPivot);
  // Three signature slanted tactical relief stripes on lid
  for (let i = -1; i <= 1; i++) {
    add(new RoundedBoxGeometry(0.075, 0.025, 0.32, 1, 0.005), steelMat, i * 0.14, 0.245, 0.51, lidPivot, 0, 0.34, 0);
  }
  // Lid reinforcement ribs
  for (const rx of [-0.56, 0.56]) {
    add(new RoundedBoxGeometry(0.16, 0.25, 1.04, 2, 0.025), darkMat, rx, 0.11, 0.51, lidPivot);
  }

  return { root, lidPivot, clasps, ledMat };
}

/**
 * Interactive 3D shop preview renderer for a single case card.
 */
export class CasePreviewScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1.5, 0.1, 20);
  private rig: CrateRig;
  private hovered = false;
  private frame = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, def: CaseDefinition) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.camera.position.set(0, 1.15, 2.85);
    this.camera.lookAt(0, 0.06, 0);

    this.scene.add(new THREE.HemisphereLight(0xd8ecff, 0x3b2c24, 1.4));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.7);
    key.position.set(2.4, 3.2, 2.6);
    const rim = new THREE.DirectionalLight(new THREE.Color(def.accent), 1.6);
    rim.position.set(-2.5, 1.4, -2.0);
    this.scene.add(key, rim);

    this.rig = buildCrateRig(def);
    this.rig.root.rotation.set(0.08, -0.52, 0);
    this.scene.add(this.rig.root);

    const resize = () => {
      if (!canvas.clientWidth || this.disposed) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight || Math.round(w * 0.66);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
    };
    const obs = new ResizeObserver(resize);
    obs.observe(canvas);
    resize();

    let speed = 0.42;
    let t = Math.random() * 4;
    let last = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden || !canvas.clientWidth || document.querySelector('dialog[open]')) return;
      t += dt;
      speed = THREE.MathUtils.lerp(speed, this.hovered ? 1.15 : 0.36, 1 - Math.exp(-6 * dt));
      this.rig.root.rotation.y += dt * speed;
      this.rig.root.position.y = Math.sin(t * 1.9) * 0.035;
      this.rig.lidPivot.rotation.x = this.hovered ? -0.11 : 0;
      this.renderer.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(tick);
    this.cleanupObserver = () => obs.disconnect();
  }

  private cleanupObserver: () => void;

  public setHovered(h: boolean) {
    this.hovered = h;
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.cleanupObserver();
    this.scene.traverse(m => {
      if (m instanceof THREE.Mesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }
}

/**
 * Full cinematic 3D case unboxing stage:
 *  0.0s - 0.8s: Crate vibrates & front clasps snap open
 *  0.8s - 2.0s: Hinged lid swings open (-108°), rarity light column & particles shoot skyward
 *  1.4s - 3.2s: 3D dropped weapon (with Mythic/Elite geometry!) ascends out of crate into hero spin
 */
export class CaseOpeningStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 30);
  private skins = new SkinGenerator();
  private rig: CrateRig;
  private beam: THREE.Mesh;
  private beamMat: THREE.MeshBasicMaterial;
  private itemGroup: THREE.Group;
  private particles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];
  private particleGeo = new THREE.OctahedronGeometry(0.026, 0);
  private particleMat: THREE.MeshBasicMaterial;
  private accentLight: THREE.PointLight;
  private frame = 0;
  private disposed = false;
  private elapsed = 0;
  private revealed = false;
  private skipped = false;
  private onReveal: () => void;
  private onStageSound: (stage: 'latch' | 'open') => void;
  private firedLatch = false;
  private firedOpen = false;
  private cleanupObserver: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    caseDef: CaseDefinition,
    drop: SkinDefinition,
    onStageSound: (stage: 'latch' | 'open') => void,
    onReveal: () => void
  ) {
    this.onReveal = onReveal;
    this.onStageSound = onStageSound;

    const rarityColor = new THREE.Color(RARITIES[drop.rarity].color);
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.camera.position.set(0, 1.12, 3.35);
    this.camera.lookAt(0, 0.36, 0);

    this.scene.add(new THREE.HemisphereLight(0xdff0ff, 0x302620, 1.55));
    const key = new THREE.DirectionalLight(0xfff4e0, 2.8);
    key.position.set(2.2, 3.8, 3.0);
    const fill = new THREE.DirectionalLight(0x7ac4ff, 1.1);
    fill.position.set(-2.4, 1.6, 1.2);
    this.scene.add(key, fill);

    this.accentLight = new THREE.PointLight(rarityColor, 0, 7.5, 1.6);
    this.accentLight.position.set(0, 0.65, 0.25);
    this.scene.add(this.accentLight);

    // 3D Crate
    this.rig = buildCrateRig(caseDef);
    this.rig.root.position.set(0, -0.34, 0);
    this.rig.root.rotation.set(0.04, -0.26, 0);
    this.scene.add(this.rig.root);

    // Volumetric rising light shaft
    this.beamMat = new THREE.MeshBasicMaterial({
      color: rarityColor,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.34, 2.8, 24, 1, true), this.beamMat);
    this.beam.position.set(0, 1.15, 0);
    this.scene.add(this.beam);

    this.particleMat = new THREE.MeshBasicMaterial({
      color: rarityColor,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Actual 3D weapon model rising from crate
    const mats = this.skins.getMaterialSet(drop.weapon, drop.id);
    this.itemGroup = WeaponViewModel.displayItem(drop.weapon, mats, drop.id);
    const box = new THREE.Box3().setFromObject(this.itemGroup, true);
    const maxDim = Math.max(box.getSize(new THREE.Vector3()).x, 0.35);
    const scale = 1.65 / maxDim;
    this.itemGroup.scale.setScalar(scale);
    const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
    this.itemGroup.position.set(-center.x, -0.18, -center.z);
    this.itemGroup.visible = false;
    this.scene.add(this.itemGroup);

    const resize = () => {
      if (!canvas.clientWidth || this.disposed) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight || Math.round(w * 0.56);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
    };
    const obs = new ResizeObserver(resize);
    obs.observe(canvas);
    resize();
    this.cleanupObserver = () => obs.disconnect();

    let last = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(tick);
      const dt = Math.min(0.25, Math.max(0.001, (now - last) / 1000));
      last = now;
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(tick);
  }

  public skip() {
    if (this.skipped) return;
    this.skipped = true;
    this.elapsed = Math.max(this.elapsed, 3.0);
  }

  private step(dt: number) {
    this.elapsed += dt;
    const t = this.elapsed;
    this.rig.root.rotation.y = -0.26 + Math.sin(t * 0.65) * 0.14;

    // 1. Latch snap (0.2s - 0.7s)
    if (t >= 0.25 && !this.firedLatch) {
      this.firedLatch = true;
      this.onStageSound('latch');
    }
    const latchP = THREE.MathUtils.clamp((t - 0.25) / 0.35, 0, 1);
    for (const c of this.rig.clasps) {
      c.rotation.x = latchP * 1.15;
    }

    // Subtle tension tremble before opening
    if (t < 0.85) {
      this.rig.root.position.x = Math.sin(t * 48) * 0.012 * (t / 0.85);
      this.rig.ledMat.emissiveIntensity = 1.5 + Math.sin(t * 20) * 0.8;
    } else {
      this.rig.root.position.x = 0;
    }

    // 2. Lid open & beam rise (0.85s - 1.95s)
    if (t >= 0.85 && !this.firedOpen) {
      this.firedOpen = true;
      this.onStageSound('open');
      this.rig.ledMat.color.copy(this.beamMat.color);
      this.rig.ledMat.emissive.copy(this.beamMat.color);
      this.rig.ledMat.emissiveIntensity = 2.6;
    }
    const openT = THREE.MathUtils.smoothstep(t, 0.85, 1.75);
    this.rig.lidPivot.rotation.x = -openT * 1.92;

    const beamFade = openT * (1 - THREE.MathUtils.smoothstep(t, 3.2, 4.2) * 0.55);
    this.beamMat.opacity = beamFade * 0.34;
    this.beam.rotation.y += dt * 0.8;
    this.accentLight.intensity = openT * 7.5;

    // Spawn rising energy motes while open
    if (t > 0.9 && t < 3.6 && Math.random() < 0.45) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMat);
      m.position.set((Math.random() - 0.5) * 0.65, -0.1, (Math.random() - 0.5) * 0.45);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.9 + Math.random() * 0.9, (Math.random() - 0.5) * 0.25),
        life: 1.1,
      });
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.removeFromParent();
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(p.life);
      }
    }

    // 3. 3D weapon ascends out of the crate (1.15s - 2.65s)
    if (t >= 1.15) {
      this.itemGroup.visible = true;
      const rise = THREE.MathUtils.smoothstep(t, 1.15, 2.45);
      const easeOut = 1 - Math.pow(1 - rise, 3);
      this.itemGroup.position.y = -0.16 + easeOut * 0.84 + Math.sin(t * 2.2) * 0.025 * easeOut;
      this.itemGroup.rotation.y = -Math.PI / 2 + (1 - easeOut) * Math.PI * 2 + Math.sin(t * 0.85) * 0.28 * easeOut;
      this.itemGroup.rotation.x = Math.sin(t * 1.1) * 0.08 * easeOut;
      WeaponViewModel.animateAddon(this.itemGroup, t);
    }

    if (t >= 2.65 && !this.revealed) {
      this.revealed = true;
      this.onReveal();
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.cleanupObserver();
    this.particles.forEach(p => p.mesh.removeFromParent());
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.skins.dispose();
    this.scene.traverse(m => {
      if (m instanceof THREE.Mesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }
}
