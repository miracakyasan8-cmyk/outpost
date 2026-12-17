import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EquippedWeaponId, SkinVariant, Team, WeaponId } from '../types';
import { camouflage } from '../entities/AgentRig';
import { getSkinGeometryMod, type GeometryModId } from '../progression/skinCatalog';
import { SkinGenerator, type WeaponMaterialSet } from './SkinGenerator';
import { buildWeaponRig, type BuiltWeaponRig } from './WeaponModels';

/**
 * First-person weapon viewmodel renderer living in its own isolated scene so guns
 * NEVER clip into world walls/crates (authentic FPS dual-pass rendering).
 */
export class WeaponViewModel {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  private readonly rootPivot = new THREE.Group();
  private readonly rigs = new Map<EquippedWeaponId, BuiltWeaponRig>();
  private meleeSwing = 0;
  private readonly muzzleFlash: THREE.Group;
  private readonly muzzleLight: THREE.PointLight;
  private readonly skinGen: SkinGenerator;
  private readonly cloth = camouflage();

  private activeId: EquippedWeaponId = 'glock18';
  private activeRig!: BuiltWeaponRig;

  // Animation states
  private recoilKick = 0;
  private recoilRot = 0;
  private slideKick = 0;
  private drawTimer = 0;
  private drawDuration = 0.5;
  private reloadProgress = -1; // -1 when not reloading
  private inspectTimer = 0;
  private flashTimer = 0;
  private swayX = 0;
  private swayY = 0;
  private boltAnim = 0;
  private addonClock = 0;

  constructor(aspect: number, fov: number, skinGen: SkinGenerator) {
    this.skinGen = skinGen;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.02, 10);
    this.scene.add(this.camera);

    // Warm sunlit key + cool sky rim & left-side bevel fill matching de_outpost lighting
    const hemi = new THREE.HemisphereLight(0xd9ecff, 0x9c7c58, 1.4);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1d6, 2.4);
    key.position.set(1.8, 2.6, 1.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9bc4f0, 0.95);
    rim.position.set(-2.2, 1.1, 0.6);
    this.scene.add(rim);

    this.camera.add(this.rootPivot);

    // Muzzle flash (crossed glowing star planes + spark burst + warm point light)
    this.muzzleFlash = this.createMuzzleFlash();
    this.muzzleFlash.visible = false;
    this.rootPivot.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0xffb85c, 0, 3.2);
    this.rootPivot.add(this.muzzleLight);

    // Build all 5 firearm rigs + tactical knife
    (['glock18', 'deagle', 'mp9', 'ak47', 'awp', 'knife'] as EquippedWeaponId[]).forEach((id) => {
      const rig = buildWeaponRig(id);
      rig.root.visible = false;
      this.rootPivot.add(rig.root);
      this.rigs.set(id, rig);
      if (id !== 'knife') this.applySkin(id, 'default');
    });

    this.setActiveWeapon('glock18', 'default', 0.45);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setTeam(team: Team) {
    const isCT = team === 'CT';
    this.rootPivot.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      if (node.userData.sleeve) {
        const mat = node.material as THREE.MeshStandardMaterial;
        mat.map = this.cloth;
        mat.color.setHex(isCT ? 0x415873 : 0xa98256);
        mat.needsUpdate = true;
      } else if (node.userData.teamTrim) {
        (node.material as THREE.MeshStandardMaterial).color.setHex(isCT ? 0x4fc3ff : 0xff8c24);
      }
    });
  }

  public setActiveWeapon(id: EquippedWeaponId, skin: SkinVariant, drawTime: number): void {
    if (this.activeRig) this.activeRig.root.visible = false;
    this.activeId = id;
    this.activeRig = this.rigs.get(id)!;
    this.activeRig.root.visible = true;
    if (id !== 'knife') this.applySkin(id, skin);
    this.drawDuration = Math.max(0.25, drawTime);
    this.drawTimer = this.drawDuration;
    this.reloadProgress = -1;
    this.inspectTimer = 0;
    this.recoilKick = 0;
    this.recoilRot = 0;
    this.slideKick = 0;
    this.meleeSwing = 0;
  }

  public applySkin(id: WeaponId, skin: SkinVariant): void {
    const rig = this.rigs.get(id);
    if (!rig) return;
    const mats = this.skinGen.getMaterialSet(id, skin);
    WeaponViewModel.paint(rig, mats);
    WeaponViewModel.applyGeometryMod(rig, getSkinGeometryMod(skin), mats);
    rig.root.userData.hasAnimatedSkinSurface = mats.body.emissiveMap?.userData.surfaceFlow === true;
  }

  private static paint(rig: BuiltWeaponRig, mats: WeaponMaterialSet) {
    rig.parts.body.forEach((m) => (m.material = mats.body));
    rig.parts.accent.forEach((m) => (m.material = mats.accent));
    rig.parts.furniture.forEach((m) => (m.material = mats.furniture));
    rig.parts.metal.forEach((m) => (m.material = mats.metal));
    rig.parts.scope.forEach((m) => (m.material = mats.scope ?? mats.metal));
  }

  private static disposeAddon(rig: BuiltWeaponRig) {
    if (!rig.addonGroup) return;
    const mats = new Set<THREE.Material>();
    rig.addonGroup.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        if (node.userData.ownMaterial) mats.add(node.material as THREE.Material);
      }
    });
    mats.forEach(mat => mat.dispose());
    rig.addonGroup.removeFromParent();
    rig.addonGroup = undefined;
  }

  /**
   * Builds cosmetic geometry for legendary, mythic and mystery finishes.
   */
  public static applyGeometryMod(
    rig: BuiltWeaponRig,
    mod: GeometryModId | undefined,
    mats: WeaponMaterialSet
  ): void {
    WeaponViewModel.disposeAddon(rig);
    if (!mod) return;

    const grp = new THREE.Group();
    grp.name = `skin-addon-${mod}`;
    const palettes: Record<GeometryModId, { glow: number; trim: number }> = {
      epic_machined: { glow: 0x62d6ff, trim: 0x9aa8b8 },
      mythic_reactor: { glow: 0xff5a26, trim: 0x55372c },
      mythic_prism: { glow: 0x5be3ff, trim: 0xa3dfff },
      mythic_spear: { glow: 0xffae33, trim: 0xc98a2e },
      elite_sovereign: { glow: 0xffd54a, trim: 0xf2c652 },
      legend_gold: { glow: 0xffd45c, trim: 0xffe4a0 },
      legend_dragon: { glow: 0xf35342, trim: 0xd3a24f },
      legend_crystal: { glow: 0x8deaff, trim: 0xb7e8f5 },
      legend_lava: { glow: 0xff642c, trim: 0xa7522c },
      legend_neon: { glow: 0x43e8d3, trim: 0xe8bd58 },
      legend_galaxy: { glow: 0xa58cff, trim: 0x745bc4 },
      elite_abyss: { glow: 0x50e8ee, trim: 0xa6dce5 },
    };
    const defaultPalette = palettes[mod];
    const glowColor = mod === 'epic_machined' ? mats.accent.color.getHex() : defaultPalette.glow;
    const trimColor = mod === 'epic_machined' ? mats.metal.color.getHex() : defaultPalette.trim;

    const glowMat = new THREE.MeshStandardMaterial({
      color: glowColor,
      emissive: glowColor,
      emissiveIntensity: 1.55,
      metalness: 0.45,
      roughness: 0.2,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: trimColor,
      metalness: 0.78,
      roughness: 0.24,
    });

    const addPart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
      own = true
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.userData.ownMaterial = own;
      grp.add(m);
      return m;
    };

    if (mod === 'epic_machined') {
      // Each Epic+ finish without a bespoke legendary rig gets a small,
      // weapon-specific set of real 3D rails, pins and a moving energy core.
      const weapon = rig.root.userData.weaponId as string | undefined;
      if (weapon === 'glock18') {
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.0024, 0.004, 0.106, 1, 0.0008), glowMat, side * 0.0205, 0.026, -0.004, 0, 0, side * 0.025);
          addPart(new RoundedBoxGeometry(0.0032, 0.009, 0.025, 1, 0.0008), trimMat, side * 0.0204, 0.025, 0.038, 0, 0, side * 0.08);
        }
        const core = addPart(new THREE.OctahedronGeometry(0.006, 0), glowMat, 0, 0.048, -0.025);
        core.userData.pulseEmissive = true;
      } else if (weapon === 'deagle') {
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.003, 0.006, 0.176, 1, 0.001), glowMat, side * 0.026, 0.039, -0.086, 0, 0, side * 0.018);
          addPart(new RoundedBoxGeometry(0.005, 0.014, 0.034, 1, 0.001), trimMat, side * 0.027, 0.038, -0.18, 0, 0, side * 0.14);
        }
        const ring = addPart(new THREE.TorusGeometry(0.021, 0.002, 6, 18), glowMat, 0, 0.028, -0.23, Math.PI / 2);
        ring.userData.spinAxis = 'z';
      } else if (weapon === 'mp9') {
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.003, 0.006, 0.24, 1, 0.001), trimMat, side * 0.036, 0.057, -0.235, 0, 0, side * 0.025);
          for (let i = 0; i < 3; i++) {
            addPart(new RoundedBoxGeometry(0.003, 0.0025, 0.026, 1, 0.0005), glowMat, side * 0.038, 0.060, -0.3 + i * 0.065);
          }
        }
        const core = addPart(new THREE.CylinderGeometry(0.008, 0.008, 0.032, 8), glowMat, 0, 0.057, -0.115, Math.PI / 2);
        core.userData.pulseEmissive = true;
      } else if (weapon === 'ak47') {
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.003, 0.007, 0.19, 1, 0.001), trimMat, side * 0.037, 0.026, -0.095, 0, 0, side * 0.02);
          for (const z of [-0.16, -0.04, 0.08]) {
            const pin = addPart(new THREE.CylinderGeometry(0.003, 0.003, 0.0025, 8), glowMat, side * 0.039, 0.026, z, 0, 0, Math.PI / 2);
            pin.userData.pulseEmissive = true;
          }
        }
        const ring = addPart(new THREE.TorusGeometry(0.021, 0.002, 6, 18), glowMat, 0, 0.06, -0.355, Math.PI / 2);
        ring.userData.spinAxis = 'z';
      } else if (weapon === 'awp') {
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.003, 0.006, 0.29, 1, 0.001), glowMat, side * 0.043, 0.055, -0.18, 0, 0, side * 0.012);
          for (const z of [-0.28, -0.16, -0.04]) {
            addPart(new RoundedBoxGeometry(0.005, 0.014, 0.024, 1, 0.001), trimMat, side * 0.044, 0.055, z, 0, 0, side * 0.12);
          }
        }
        const ring = addPart(new THREE.TorusGeometry(0.032, 0.0025, 6, 20), glowMat, 0, 0.113, -0.12, Math.PI / 2);
        ring.userData.spinAxis = 'z';
      }
    } else if (mod === 'mythic_reactor') {
      // AK-47 | İfrit Reaktörü: armored heat-sink fins + glowing reactor gas-tube core
      for (let i = 0; i < 6; i++) {
        const z = -0.17 - i * 0.034;
        for (const side of [-1, 1]) {
          addPart(new RoundedBoxGeometry(0.011, 0.034, 0.016, 1, 0.003), trimMat, side * 0.034, 0.024, z, 0.35, 0, side * 0.28);
        }
      }
      const core = addPart(new THREE.CylinderGeometry(0.014, 0.014, 0.19, 14), glowMat, 0, 0.048, -0.4, Math.PI / 2);
      core.userData.pulseEmissive = true;
      const ring = addPart(new THREE.TorusGeometry(0.024, 0.0042, 8, 22), glowMat, 0, 0.048, -0.4);
      ring.userData.spinAxis = 'z';
      addPart(new RoundedBoxGeometry(0.022, 0.012, 0.22, 1, 0.003), mats.accent, 0, 0.071, 0.03, 0, 0, 0, false);
    } else if (mod === 'mythic_prism') {
      // AWP | Kutup Prizması: crystalline barrel fins + rangefinder prism + rotating cryo ring
      for (let i = 0; i < 4; i++) {
        const z = -0.36 - i * 0.12;
        addPart(new THREE.OctahedronGeometry(0.018, 0), glowMat, -0.035, 0.036, z, 0, 0, 0.4);
        addPart(new THREE.OctahedronGeometry(0.018, 0), glowMat, 0.035, 0.036, z, 0, 0, -0.4);
      }
      addPart(new RoundedBoxGeometry(0.024, 0.03, 0.12, 1, 0.004), trimMat, 0.046, 0.112, -0.11);
      addPart(new THREE.CylinderGeometry(0.0095, 0.0095, 0.126, 12), glowMat, 0.046, 0.112, -0.11, Math.PI / 2);
      const cryoRing = addPart(new THREE.TorusGeometry(0.045, 0.004, 8, 24), glowMat, 0, 0.112, -0.255);
      cryoRing.userData.spinAxis = 'z';
    } else if (mod === 'mythic_spear') {
      // Desert Eagle | Güneş Mızrağı: heavy muzzle compensator + side wings + tritium rails
      addPart(new RoundedBoxGeometry(0.049, 0.052, 0.068, 2, 0.007), trimMat, 0, 0.03, -0.188);
      for (const side of [-1, 1]) {
        addPart(new RoundedBoxGeometry(0.006, 0.012, 0.16, 1, 0.002), glowMat, side * 0.0255, 0.034, -0.082);
        addPart(new RoundedBoxGeometry(0.004, 0.018, 0.022, 1, 0.001), glowMat, side * 0.0245, 0.032, -0.192);
        addPart(new THREE.ConeGeometry(0.008, 0.038, 4), trimMat, side * 0.023, 0.024, -0.226, -Math.PI / 2);
      }
      const ember = addPart(new THREE.OctahedronGeometry(0.011, 0), glowMat, 0, 0.07, -0.195);
      ember.userData.spinAxis = 'y';
      ember.userData.pulseEmissive = true;
    } else if (mod === 'elite_sovereign') {
      // AK-47 | Hükümdar Protokolü: gold exoskeleton ribs, forward wings, & floating gyro halo
      for (const side of [-1, 1]) {
        addPart(new RoundedBoxGeometry(0.008, 0.015, 0.31, 1, 0.0025), trimMat, side * 0.031, 0.038, 0.01, 0, 0, side * 0.22);
        addPart(new RoundedBoxGeometry(0.006, 0.012, 0.21, 1, 0.002), glowMat, side * 0.031, 0.01, -0.245);
        addPart(new RoundedBoxGeometry(0.01, 0.03, 0.095, 1, 0.003), trimMat, side * 0.026, 0.02, -0.57, -0.28, 0, side * 0.36);
      }
      addPart(new RoundedBoxGeometry(0.028, 0.012, 0.19, 1, 0.003), trimMat, 0, 0.076, 0.035);
      const gyroOuter = addPart(new THREE.TorusGeometry(0.026, 0.0036, 8, 26), trimMat, 0, 0.104, 0.035);
      gyroOuter.userData.spinAxis = 'y';
      const gyroInner = addPart(new THREE.TorusGeometry(0.017, 0.0032, 8, 22), glowMat, 0, 0.104, 0.035, Math.PI / 3);
      gyroInner.userData.spinAxis = 'x';
      const coreDiamond = addPart(new THREE.OctahedronGeometry(0.011, 0), glowMat, 0, 0.104, 0.035);
      coreDiamond.userData.spinAxis = 'y';
      coreDiamond.userData.orbitY = 0.104;
      coreDiamond.userData.pulseEmissive = true;
    } else if (mod === 'legend_dragon') {
      // Raised spine scales and a small animated crest, kept close to the slide silhouette.
      for (let i = 0; i < 7; i++) {
        const z = -0.045 - i * 0.035;
        const scale = addPart(new THREE.OctahedronGeometry(0.012, 0), trimMat, 0, 0.074, z, 0.25, 0, 0);
        scale.scale.set(1.35, 0.7, 1.25);
        if (i === 0 || i === 6) {
          const eye = addPart(new THREE.SphereGeometry(0.0045, 8, 6), glowMat, i === 0 ? -0.012 : 0.012, 0.061, z);
          eye.userData.pulseEmissive = true;
        }
      }
      const crest = addPart(new THREE.TorusGeometry(0.021, 0.003, 6, 18), glowMat, 0, 0.09, -0.09, Math.PI / 2);
      crest.userData.spinAxis = 'z';
      crest.userData.pulseEmissive = true;
    } else if (mod === 'legend_crystal') {
      for (let i = 0; i < 4; i++) {
        const shard = addPart(new THREE.OctahedronGeometry(0.014 + (i % 2) * 0.004, 0), glowMat, (i % 2 ? 1 : -1) * 0.022, 0.04, -0.04 - i * 0.036, 0, 0, 0.35);
        shard.scale.set(0.72, 1.3, 0.75);
      }
      const frostRing = addPart(new THREE.TorusGeometry(0.027, 0.0035, 7, 20), trimMat, 0, 0.096, -0.03, Math.PI / 2);
      frostRing.userData.spinAxis = 'z';
      addPart(new RoundedBoxGeometry(0.018, 0.014, 0.16, 1, 0.003), mats.accent, 0, 0.081, -0.18, 0, 0, 0, false);
    } else if (mod === 'legend_lava') {
      for (let i = 0; i < 5; i++) {
        const vent = addPart(new RoundedBoxGeometry(0.013, 0.035, 0.018, 1, 0.003), trimMat, (i % 2 ? 1 : -1) * 0.03, 0.036, -0.09 - i * 0.032, 0.28, 0, 0.18);
        vent.userData.pulseEmissive = i % 2 === 0;
      }
      const ember = addPart(new THREE.CylinderGeometry(0.009, 0.012, 0.17, 10), glowMat, 0, 0.047, -0.33, Math.PI / 2);
      ember.userData.pulseEmissive = true;
      const collar = addPart(new THREE.TorusGeometry(0.019, 0.003, 7, 18), trimMat, 0, 0.048, -0.33);
      collar.userData.spinAxis = 'z';
    } else if (mod === 'legend_neon') {
      for (const side of [-1, 1]) {
        addPart(new RoundedBoxGeometry(0.004, 0.009, 0.36, 1, 0.0015), glowMat, side * 0.035, 0.048, -0.12, 0, 0, side * 0.08);
        addPart(new RoundedBoxGeometry(0.009, 0.022, 0.052, 1, 0.002), trimMat, side * 0.03, 0.035, -0.48, 0, 0, side * 0.22);
      }
      const prism = addPart(new THREE.OctahedronGeometry(0.012, 0), glowMat, 0, 0.084, -0.04);
      prism.userData.spinAxis = 'y'; prism.userData.pulseEmissive = true;
    } else if (mod === 'legend_galaxy') {
      const orbit = addPart(new THREE.TorusGeometry(0.03, 0.003, 7, 24), trimMat, 0, 0.119, -0.16, Math.PI / 2);
      orbit.userData.spinAxis = 'x';
      const orbit2 = addPart(new THREE.TorusGeometry(0.022, 0.0025, 7, 20), glowMat, 0, 0.119, -0.16, Math.PI / 3);
      orbit2.userData.spinAxis = 'y';
      for (let i = 0; i < 3; i++) {
        const star = addPart(new THREE.OctahedronGeometry(0.006, 0), glowMat, Math.cos(i * 2.1) * 0.025, 0.119 + Math.sin(i * 2.1) * 0.025, -0.16);
        star.userData.orbitY = star.position.y; star.userData.pulseEmissive = true;
      }
    } else if (mod === 'elite_abyss') {
      // AWP optic collars and restrained floating ring, with all geometry under the scope line.
      for (const z of [-0.08, -0.17]) {
        const collar = addPart(new THREE.TorusGeometry(0.025, 0.004, 8, 24), trimMat, 0, 0.108, z, Math.PI / 2);
        collar.userData.spinAxis = z < -0.1 ? 'y' : 'z';
      }
      const core = addPart(new THREE.OctahedronGeometry(0.013, 0), glowMat, 0, 0.128, -0.12);
      core.userData.spinAxis = 'y'; core.userData.pulseEmissive = true;
      for (const side of [-1, 1]) {
        const facet = addPart(new THREE.OctahedronGeometry(0.016, 0), glowMat, side * 0.028, 0.07, -0.31, 0, 0, side * 0.4);
        facet.scale.set(0.55, 1.3, 0.7);
      }
    } else if (mod === 'legend_gold') {
      // A compact engraved gold slide trim and a small animated crown jewel.
      for (const side of [-1, 1]) {
        addPart(new RoundedBoxGeometry(0.0045, 0.008, 0.145, 1, 0.0015), trimMat, side * 0.027, 0.05, -0.08, 0, 0, side * 0.03);
        addPart(new RoundedBoxGeometry(0.006, 0.016, 0.048, 1, 0.0015), trimMat, side * 0.026, 0.043, -0.143, 0.08, 0, side * 0.12);
        const jewel = addPart(new THREE.OctahedronGeometry(0.006, 0), glowMat, side * 0.027, 0.058, -0.09);
        jewel.userData.pulseEmissive = true;
      }
      for (const x of [-0.009, 0, 0.009]) {
        const crown = addPart(new THREE.ConeGeometry(0.005, 0.013, 5), trimMat, x, 0.073, -0.034);
        crown.rotation.z = x * 4;
      }
      const crest = addPart(new THREE.OctahedronGeometry(0.009, 0), glowMat, 0, 0.08, -0.034);
      crest.userData.spinAxis = 'y';
      crest.userData.pulseEmissive = true;
    }

    rig.root.add(grp);
    rig.addonGroup = grp;
  }

  public static animateAddon(root: THREE.Object3D, t: number): void {
    root.traverse(node => {
      if (node.userData.spinAxis === 'x') node.rotation.x = t * 1.9;
      if (node.userData.spinAxis === 'y') node.rotation.y = t * 2.1;
      if (node.userData.spinAxis === 'z') node.rotation.z = t * 2.3;
      if (typeof node.userData.orbitY === 'number') {
        node.position.y = node.userData.orbitY + Math.sin(t * 3.2) * 0.0035;
      }
      if (node.userData.pulseEmissive && node instanceof THREE.Mesh) {
        const m = node.material as THREE.MeshStandardMaterial;
        if ('emissiveIntensity' in m) m.emissiveIntensity = 1.15 + Math.sin(t * 4.2) * 0.45;
      }
      if (node instanceof THREE.Mesh) {
        const list = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of list) {
          const surface = material as THREE.MeshStandardMaterial;
          const flow = surface.emissiveMap;
          if (!flow?.userData.surfaceFlow || surface.userData.surfaceFrame === Math.floor(t * 24)) continue;
          surface.userData.surfaceFrame = Math.floor(t * 24);
          flow.offset.set((t * 0.022) % 1, (t * 0.007) % 1);
          const base = Number(surface.userData.surfaceGlow ?? surface.emissiveIntensity);
          surface.emissiveIntensity = base * (0.88 + Math.sin(t * 2.7) * 0.12);
        }
      }
    });
  }

  public static displayItem(id: WeaponId, mats: WeaponMaterialSet, skinId: SkinVariant = 'default') {
    const rig = buildWeaponRig(id);
    WeaponViewModel.paint(rig, mats);
    WeaponViewModel.applyGeometryMod(rig, getSkinGeometryMod(skinId), mats);
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, -Math.PI / 2, 0);
    const hidden: THREE.Mesh[] = [];
    const costumeMats = new Set<THREE.Material>();
    rig.root.traverse(m => {
      if (m instanceof THREE.Mesh && m.userData.costume) {
        hidden.push(m);
        costumeMats.add(m.material as THREE.Material);
      }
    });
    for (const mesh of hidden) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    costumeMats.forEach(mat => mat.dispose());
    return rig.root;
  }

  public triggerFire(recoilScale: number, isAwp = false, melee = false): void {
    this.recoilKick = Math.min(0.11, this.recoilKick + 0.042 * recoilScale);
    this.recoilRot = Math.min(0.22, this.recoilRot + 0.075 * recoilScale);
    this.slideKick = 1;
    if (melee) { this.meleeSwing = 0.34; return; }
    this.flashTimer = 0.048;
    this.inspectTimer = 0;
    if (isAwp) this.boltAnim = 1.0;

    this.activeRig.root.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    this.activeRig.muzzle.getWorldPosition(wp);
    this.rootPivot.worldToLocal(wp);
    this.muzzleFlash.position.copy(wp);
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    const s = (0.75 + Math.random() * 0.45) * (isAwp ? 1.7 : recoilScale > 1.2 ? 1.35 : 1.0);
    this.muzzleFlash.scale.setScalar(s);
    this.muzzleFlash.visible = true;
    this.muzzleLight.position.copy(wp).add(new THREE.Vector3(0, 0.02, 0.08));
    this.muzzleLight.intensity = 6.5;
  }

  public triggerInspect(): void {
    if (this.reloadProgress < 0 && this.drawTimer <= 0) {
      this.inspectTimer = 2.8;
    }
  }

  public setReloadProgress(p: number): void {
    this.reloadProgress = p;
    if (p >= 0) this.inspectTimer = 0;
  }

  public addLookSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018, -0.04, 0.04);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00014, -0.03, 0.03);
  }

  public update(dt: number, bobPhase: number, bobIntensity: number, isCrouching: boolean): void {
    const rig = this.activeRig;
    if (!rig) return;

    const recLerp = 1 - Math.exp(-15 * dt);
    this.recoilKick = THREE.MathUtils.lerp(this.recoilKick, 0, recLerp);
    this.recoilRot = THREE.MathUtils.lerp(this.recoilRot, 0, recLerp);
    this.slideKick = THREE.MathUtils.lerp(this.slideKick, 0, 1 - Math.exp(-28 * dt));
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, 1 - Math.exp(-10 * dt));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, 1 - Math.exp(-10 * dt));

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      } else {
        this.muzzleLight.intensity = (this.flashTimer / 0.048) * 6.5;
        const progress = 1 - this.flashTimer / 0.048;
        this.muzzleFlash.children.forEach((particle, i) => {
          const velocity = particle.userData.velocity as THREE.Vector3 | undefined;
          if (velocity) {
            particle.position.copy(velocity).multiplyScalar(progress);
            particle.scale.setScalar(1.12 - progress);
          } else if (i < 5) particle.scale.setScalar(1.3 - progress);
        });
      }
    }

    const bobX = Math.cos(bobPhase * 0.5) * 0.012 * bobIntensity;
    const bobY = Math.abs(Math.sin(bobPhase * 0.5)) * -0.011 * bobIntensity;
    const crouchY = isCrouching ? -0.015 : 0;

    let posX = rig.basePos.x + bobX + this.swayX;
    let posY = rig.basePos.y + bobY + this.swayY + crouchY;
    let posZ = rig.basePos.z + this.recoilKick;

    let rotX = rig.baseRot.x + this.recoilRot;
    let rotY = rig.baseRot.y + this.swayX * 0.9;
    let rotZ = rig.baseRot.z - this.swayX * 1.1;

    if (this.meleeSwing > 0) {
      this.meleeSwing = Math.max(0, this.meleeSwing - dt);
      const swing = Math.sin((1 - this.meleeSwing / 0.34) * Math.PI);
      posX -= swing * 0.19;
      posY += swing * 0.08;
      posZ -= swing * 0.16;
      rotX -= swing * 0.52;
      rotY += swing * 0.65;
      rotZ += swing * 1.12;
    }

    if (this.drawTimer > 0) {
      this.drawTimer = Math.max(0, this.drawTimer - dt);
      const t = this.drawTimer / this.drawDuration;
      const ease = t * t;
      posY -= ease * 0.24;
      rotX -= ease * 0.65;
      rotZ += ease * 0.25;
    }

    if (this.reloadProgress >= 0) {
      const p = this.reloadProgress;
      const env = Math.sin(Math.min(1, p) * Math.PI);
      posY += env * 0.047;
      posX -= env * 0.11;
      rotY += env * 0.43;
      rotX += env * 0.18;
      rotZ += env * 0.64;
      if (rig.mag) {
        const drop = Math.sin(THREE.MathUtils.smoothstep(p, 0.12, 0.82) * Math.PI);
        rig.mag.position.y = rig.mag.userData.baseY - drop * 0.28;
        rig.mag.position.x = -drop * 0.078;
        rig.mag.rotation.z = -drop * 0.32;
      }
    } else if (rig.mag) {
      rig.mag.position.y = rig.mag.userData.baseY as number;
      rig.mag.position.x = rig.mag.rotation.z = 0;
    }

    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
      const u = 1 - this.inspectTimer / 2.8;
      const env = u < 0.18 ? u / 0.18 : u > 0.82 ? (1 - u) / 0.18 : 1;
      const wave = Math.sin(u * Math.PI * 2) * 0.16;
      posX -= env * 0.12;
      posY += env * 0.04;
      posZ += env * 0.05;
      rotY += env * (0.95 + wave);
      rotZ += env * 0.36;
      rotX += env * 0.14;
    }

    // Pistol slide & AK-47 bolt carrier blowback
    if (rig.slide) {
      rig.slide.position.z = (rig.slide.userData.baseZ as number) + this.slideKick * 0.048;
    }

    // AWP bolt action cycle
    if (this.boltAnim > 0 && rig.bolt) {
      this.boltAnim = Math.max(0, this.boltAnim - dt * 1.15);
      const b = 1 - this.boltAnim;
      const pull = b > 0.35 && b < 0.85 ? Math.sin(((b - 0.35) / 0.5) * Math.PI) : 0;
      rig.bolt.position.z = (rig.bolt.userData.baseZ as number) + pull * 0.07;
      rig.bolt.rotation.z = pull * 0.85;
      rotZ += pull * 0.12;
    }

    this.addonClock += dt;
    if (rig.addonGroup || rig.root.userData.hasAnimatedSkinSurface) WeaponViewModel.animateAddon(rig.root, this.addonClock);

    rig.root.position.set(posX, posY, posZ);
    rig.root.rotation.set(rotX, rotY, rotZ);
  }

  public getActiveId(): EquippedWeaponId {
    return this.activeId;
  }

  private createMuzzleFlash(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8dc,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.045), mat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.16), mat);
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.032), mat);
    p3.rotation.z = Math.PI / 4;
    const p4 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.032), mat);
    p4.rotation.z = -Math.PI / 4;
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.032, 8), coreMat);
    g.add(p1, p2, p3, p4, core);
    const geo = new THREE.OctahedronGeometry(0.004);
    for (let i = 0; i < 24; i++) {
      const spark = new THREE.Mesh(geo, i % 4 ? mat : coreMat);
      const a = i * 2.39996;
      spark.userData.velocity = new THREE.Vector3(Math.cos(a), Math.sin(a), -Math.random()).multiplyScalar(0.04 + Math.random() * 0.16);
      g.add(spark);
    }
    return g;
  }
}
