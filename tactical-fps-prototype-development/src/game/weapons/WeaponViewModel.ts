import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EquippedWeaponId, SkinVariant, Team, WeaponId } from '../types';
import { camouflage } from '../entities/AgentRig';
import { getSkinDef, type GeometryModId } from '../progression/skinCatalog';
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
    WeaponViewModel.applyGeometryMod(rig, getSkinDef(skin)?.geometryMod, mats);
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
   * Builds extra sculpted/animated 3D geometry on Mythic (3) and Elite (1) finishes.
   */
  public static applyGeometryMod(
    rig: BuiltWeaponRig,
    mod: GeometryModId | undefined,
    mats: WeaponMaterialSet
  ): void {
    WeaponViewModel.disposeAddon(rig);
    if (!mod) return;

    const grp = new THREE.Group();
    const glowColor =
      mod === 'mythic_prism' ? 0x5be3ff
      : mod === 'mythic_spear' ? 0xffae33
      : mod === 'elite_sovereign' ? 0xffd54a
      : 0xff5a26;

    const glowMat = new THREE.MeshStandardMaterial({
      color: glowColor,
      emissive: glowColor,
      emissiveIntensity: 1.55,
      metalness: 0.45,
      roughness: 0.2,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color:
        mod === 'elite_sovereign' ? 0xf2c652
        : mod === 'mythic_prism' ? 0xa3dfff
        : mod === 'mythic_spear' ? 0xc98a2e
        : 0x3a3236,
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

    if (mod === 'mythic_reactor') {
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
    });
  }

  public static displayItem(id: WeaponId, mats: WeaponMaterialSet, skinId: SkinVariant = 'default') {
    const rig = buildWeaponRig(id);
    WeaponViewModel.paint(rig, mats);
    WeaponViewModel.applyGeometryMod(rig, getSkinDef(skinId)?.geometryMod, mats);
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
    if (rig.addonGroup) WeaponViewModel.animateAddon(rig.addonGroup, this.addonClock);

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
