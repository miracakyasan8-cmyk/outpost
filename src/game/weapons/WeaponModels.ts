import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EquippedWeaponId } from '../types';

export interface BuiltWeaponRig {
  root: THREE.Group;
  muzzle: THREE.Object3D;
  slide?: THREE.Object3D;
  mag?: THREE.Object3D;
  bolt?: THREE.Object3D;
  addonGroup?: THREE.Group;
  parts: {
    body: THREE.Mesh[];
    accent: THREE.Mesh[];
    furniture: THREE.Mesh[];
    metal: THREE.Mesh[];
    scope: THREE.Mesh[];
  };
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
}

type SkinBucket = keyof BuiltWeaponRig['parts'];
type FixedBucket = 'bore' | 'gunmetal' | 'steel' | 'rubber' | 'tritium' | 'lens' | 'reflex' | 'brass';
type CostumeBucket = 'glove' | 'gloveArmor' | 'gloveTrim' | 'sleeve';
type Bucket = SkinBucket | FixedBucket | CostumeBucket;

const SKIN_BUCKETS = new Set<string>(['body', 'accent', 'furniture', 'metal', 'scope']);
const COSTUME_BUCKETS = new Set<string>(['glove', 'gloveArmor', 'gloveTrim', 'sleeve']);

function rbox(w: number, h: number, d: number, bevelRatio = 0.14, segs = 1): THREE.BufferGeometry {
  const r = Math.min(w, h, d) * bevelRatio;
  if (r <= 0.0004) return new THREE.BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, segs, r);
}

function cyl(rt: number, rb: number, h: number, segs = 16): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, segs);
}

/**
 * Extrudes a 2D side-profile defined in [z, y] coordinates (-Z = forward/muzzle, +Y = up)
 * symmetrically across the X axis, with optional cutout holes and normalized skin UVs.
 */
function extrudeProfile(
  points: ReadonlyArray<readonly [number, number]>,
  thickness: number,
  bevel = 0.0025,
  holes: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [],
  uvScale = 3.8
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => {
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();

  for (const holePts of holes) {
    const path = new THREE.Path();
    holePts.forEach(([z, y], i) => {
      if (i === 0) path.moveTo(z, y);
      else path.lineTo(z, y);
    });
    path.closePath();
    shape.holes.push(path);
  }

  const b = Math.min(bevel, thickness * 0.28);
  const depth = Math.max(0.001, thickness - b * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: b > 0.0003,
    bevelThickness: b,
    bevelSize: b * 0.85,
    bevelSegments: 1,
    curveSegments: 8,
    steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  // Maps shape X -> +Z, shape Y -> +Y, extrusion Z -> -X (symmetric)
  geo.rotateY(-Math.PI / 2);

  const uv = geo.attributes.uv;
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * uvScale + 0.5, uv.getY(i) * uvScale + 0.5);
    }
    uv.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds detailed, silhouette-distinct 3D rigs for all 5 firearms and the tactical knife.
 * Skin-mapped surfaces stay cleanly separated from fixed mechanical recesses/optics and
 * first-person glove/sleeve costume meshes.
 */
export function buildWeaponRig(id: EquippedWeaponId): BuiltWeaponRig {
  const root = new THREE.Group();
  root.userData.weaponId = id;
  const parts: BuiltWeaponRig['parts'] = {
    body: [],
    accent: [],
    furniture: [],
    metal: [],
    scope: [],
  };

  const placeholder = new THREE.MeshStandardMaterial({ color: 0x444950 });
  const fixed: Record<FixedBucket, THREE.MeshStandardMaterial> = {
    bore: new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.96, metalness: 0.08 }),
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x343b45, roughness: 0.36, metalness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9d3dd, roughness: 0.22, metalness: 0.86 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x191c21, roughness: 0.9, metalness: 0.04 }),
    tritium: new THREE.MeshStandardMaterial({
      color: 0xb6ffd4,
      emissive: 0x3ef08a,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.05,
    }),
    lens: new THREE.MeshStandardMaterial({
      color: 0x4ebcf2,
      metalness: 0.86,
      roughness: 0.06,
      emissive: 0x0b314a,
      emissiveIntensity: 0.55,
    }),
    reflex: new THREE.MeshStandardMaterial({
      color: 0x62d4ff,
      metalness: 0.4,
      roughness: 0.08,
      emissive: 0x103b4f,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    brass: new THREE.MeshStandardMaterial({ color: 0xcfa049, roughness: 0.28, metalness: 0.86 }),
  };

  const costume: Record<CostumeBucket, THREE.MeshStandardMaterial> = {
    glove: new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.86, metalness: 0.06 }),
    gloveArmor: new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.46, metalness: 0.32 }),
    gloveTrim: new THREE.MeshStandardMaterial({ color: 0x4aa8e8, roughness: 0.45, metalness: 0.2 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x41536b, roughness: 0.92, metalness: 0.02 }),
  };

  const add = (
    geo: THREE.BufferGeometry,
    bucket: Bucket,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    parent: THREE.Object3D = root
  ): THREE.Mesh => {
    const isSkin = SKIN_BUCKETS.has(bucket);
    const isCostume = COSTUME_BUCKETS.has(bucket);
    const mat = isSkin
      ? placeholder
      : isCostume
        ? costume[bucket as CostumeBucket]
        : fixed[bucket as FixedBucket];
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.sleeve = bucket === 'sleeve';
    m.userData.teamTrim = bucket === 'gloveTrim';
    m.userData.costume = isCostume;
    m.userData.rigMat = !isSkin && !isCostume;
    parent.add(m);
    if (isSkin) parts[bucket as SkinBucket].push(m);
    return m;
  };

  // Hollow trigger guard + curved trigger blade
  const addTriggerAssembly = (
    zFront: number,
    zRear: number,
    yTop: number,
    yBot: number,
    width: number,
    bar: number,
    guardBucket: Bucket,
    squaredFront = true
  ) => {
    const zMid = (zFront + zRear) * 0.5;
    const fDrop = squaredFront ? zFront : zFront + (zRear - zFront) * 0.14;
    const outer: Array<[number, number]> = [
      [zFront, yTop],
      [zRear, yTop],
      [zRear, yBot + bar * 0.6],
      [zRear - bar * 0.7, yBot],
      [fDrop + bar * 0.4, yBot],
      [fDrop, yBot + bar * 1.1],
    ];
    const inner: Array<[number, number]> = [
      [zFront + bar * 1.05, yTop - bar * 0.55],
      [zRear - bar * 1.05, yTop - bar * 0.55],
      [zRear - bar * 1.05, yBot + bar],
      [fDrop + bar * 1.15, yBot + bar],
    ];
    add(extrudeProfile(outer, width, 0.0012, [inner], 5), guardBucket);
    // Curved trigger blade
    const h = yTop - yBot - bar;
    add(rbox(width * 0.34, h * 0.52, 0.006, 0.25), 'gunmetal', 0, yTop - h * 0.3, zMid + 0.004, 0.18);
    add(rbox(width * 0.32, h * 0.42, 0.0055, 0.25), 'steel', 0, yTop - h * 0.64, zMid + 0.001, -0.34);
  };

  // Picatinny rail strip with crisp spaced lugs
  const addPicatinny = (y: number, zStart: number, zEnd: number, width: number, step = 0.014, parent: THREE.Object3D = root, bucket: Bucket = 'gunmetal') => {
    const len = zEnd - zStart;
    add(rbox(width * 0.88, 0.0055, len, 0.12), bucket, 0, y, (zStart + zEnd) * 0.5, 0, 0, 0, parent);
    const count = Math.max(2, Math.floor((len - 0.008) / step));
    for (let i = 0; i <= count; i++) {
      const z = zStart + 0.005 + i * ((len - 0.01) / count);
      add(rbox(width, 0.005, step * 0.52, 0.12), bucket, 0, y + 0.004, z, 0, 0, 0, parent);
    }
  };

  // Hollow muzzle opening ring + dark inner bore
  const addMuzzleBore = (y: number, zTip: number, outerR: number, innerR: number, parent: THREE.Object3D = root) => {
    add(new THREE.TorusGeometry((outerR + innerR) * 0.5, (outerR - innerR) * 0.52, 8, 18), 'gunmetal', 0, y, zTip, 0, 0, 0, parent);
    add(new THREE.CircleGeometry(innerR, 14), 'bore', 0, y, zTip - 0.001, 0, Math.PI, 0, parent);
  };

  // Right-hand tactical glove wrapping a pistol/rifle grip
  const addRightHand = (x: number, y: number, z: number, withForearm = true) => {
    add(rbox(0.064, 0.068, 0.082, 0.36, 2), 'glove', x + 0.006, y, z, -0.22);
    // Hard knuckle plate
    add(rbox(0.018, 0.052, 0.056, 0.35), 'gloveArmor', x + 0.036, y + 0.006, z - 0.004, -0.22);
    // Wrapped fingers along front of grip
    for (let i = 0; i < 3; i++) {
      add(rbox(0.052, 0.015, 0.018, 0.4), 'glove', x + 0.002, y + 0.014 - i * 0.019, z - 0.036 + i * 0.004, -0.15);
    }
    // Thumb resting on left side of grip
    add(rbox(0.018, 0.02, 0.052, 0.4), 'glove', x - 0.028, y + 0.026, z - 0.008, 0.14, 0.16);
    if (withForearm) {
      add(rbox(0.072, 0.068, 0.034, 0.35), 'gloveArmor', x + 0.018, y - 0.022, z + 0.062, -0.26, -0.1);
      add(rbox(0.075, 0.012, 0.022, 0.25), 'gloveTrim', x + 0.019, y + 0.008, z + 0.064, -0.26, -0.1);
      add(rbox(0.078, 0.074, 0.24, 0.38, 2), 'sleeve', x + 0.034, y - 0.055, z + 0.175, -0.28, -0.12);
    }
  };

  // Left support hand & tactical forearm for rifles/SMGs
  const addSupportArm = (gripZ: number, gripY: number, isVerticalGrip: boolean) => {
    // Palm & wrapped fingers
    add(rbox(0.064, 0.058, 0.088, 0.38, 2), 'glove', -0.016, gripY - 0.004, gripZ, 0.08, 0.12);
    for (let i = 0; i < 4; i++) {
      const fz = gripZ - 0.03 + i * 0.019;
      if (isVerticalGrip) {
        add(rbox(0.05, 0.015, 0.018, 0.4), 'glove', -0.004, gripY + 0.022 - i * 0.017, gripZ - 0.018, 0, 0.1);
      } else {
        add(rbox(0.016, 0.044, 0.015, 0.4), 'glove', -0.034, gripY + 0.02, fz, -0.06, 0, 0.22);
        add(rbox(0.044, 0.015, 0.015, 0.4), 'glove', -0.006, gripY - 0.022, fz);
      }
    }
    // Thumb clamping upper-left edge of handguard
    add(rbox(0.018, 0.018, 0.052, 0.4), 'glove', -0.032, gripY + 0.042, gripZ + 0.004, 0.12, -0.18);
    // Molded carbon knuckle guard
    add(rbox(0.022, 0.04, 0.072, 0.35), 'gloveArmor', -0.044, gripY + 0.004, gripZ + 0.005, 0, -0.1, 0.15);
    // Wrist cuff, tactical strap & low-profile wrist watch (never tainted by weapon skin!)
    add(rbox(0.082, 0.076, 0.125, 0.38, 2), 'glove', -0.062, gripY - 0.032, gripZ + 0.058, 0.38, -0.56);
    add(rbox(0.098, 0.09, 0.042, 0.34), 'gloveArmor', -0.102, gripY - 0.06, gripZ + 0.118, 0.38, -0.58);
    add(rbox(0.064, 0.014, 0.036, 0.28), 'gloveArmor', -0.092, gripY - 0.014, gripZ + 0.122, 0.38, -0.58);
    add(rbox(0.044, 0.006, 0.01, 0.2), 'gloveTrim', -0.091, gripY - 0.006, gripZ + 0.123, 0.38, -0.58);
    // Tapered camo forearm sleeve
    add(rbox(0.104, 0.096, 0.4, 0.38, 2), 'sleeve', -0.172, gripY - 0.104, gripZ + 0.222, 0.38, -0.58);
  };

  const muzzle = new THREE.Object3D();
  let slide: THREE.Object3D | undefined;
  let mag: THREE.Object3D | undefined;
  let bolt: THREE.Object3D | undefined;
  let basePos = new THREE.Vector3(0.24, -0.22, -0.44);
  const baseRot = new THREE.Euler(0.025, 0.105, -0.045);

  if (id === 'knife') {
    basePos.set(0.22, -0.21, -0.43);
    baseRot.set(0.18, 0.28, -0.22);

    // Sculpted tactical clip-point/tanto blade: dark coated upper spine + gleaming satin-steel bevel
    const spinePts: Array<[number, number]> = [
      [-0.075, -0.006],
      [-0.075, 0.022],
      [-0.245, 0.024],
      [-0.332, 0.009], // clip-point tip
      [-0.26, -0.003],
      [-0.102, -0.006],
      [-0.092, -0.012], // ricasso / choil
    ];
    add(extrudeProfile(spinePts, 0.0082, 0.0018, [], 4), 'gunmetal');

    // Gleaming sharpened primary bevel edge (clearly visible below coated spine)
    const edgePts: Array<[number, number]> = [
      [-0.102, -0.004],
      [-0.258, -0.001],
      [-0.338, 0.008],
      [-0.275, -0.023],
      [-0.105, -0.021],
    ];
    add(extrudeProfile(edgePts, 0.0062, 0.0014, [], 4), 'steel');
    // Bright swedge highlight along clip-point spine
    add(rbox(0.005, 0.0035, 0.09, 0.2), 'steel', 0, 0.017, -0.288, -0.17);

    // Recessed fuller groove on both sides + dorsal spine jimping
    for (const s of [-1, 1]) {
      add(rbox(0.002, 0.0065, 0.135, 0.2), 'bore', s * 0.0038, 0.01, -0.175);
    }
    for (let i = 0; i < 6; i++) {
      add(rbox(0.009, 0.004, 0.005, 0.15), 'steel', 0, 0.024, -0.092 - i * 0.011);
    }
    // Partial lower serrations near ricasso
    for (let i = 0; i < 4; i++) {
      add(rbox(0.006, 0.004, 0.004, 0.1), 'bore', 0, -0.02, -0.116 - i * 0.009);
    }

    // Angled double crossguard with brass liner accent
    add(rbox(0.032, 0.076, 0.014, 0.25), 'gunmetal', 0, 0.002, -0.072, 0.12);
    add(rbox(0.034, 0.056, 0.004, 0.2), 'brass', 0, 0.002, -0.064);

    // Ergonomic contoured G10 grip with finger grooves & Torx bolts
    const gripPts: Array<[number, number]> = [
      [-0.062, 0.019],
      [0.062, 0.015],
      [0.078, 0.002],
      [0.068, -0.022],
      [0.032, -0.017],
      [0.002, -0.022],
      [-0.028, -0.016],
      [-0.062, -0.021],
    ];
    add(extrudeProfile(gripPts, 0.028, 0.004, [], 5), 'rubber');
    for (const s of [-1, 1]) {
      add(rbox(0.005, 0.024, 0.105, 0.25), 'gunmetal', s * 0.013, 0.0, 0.004);
      for (const z of [-0.036, 0.004, 0.042]) {
        add(cyl(0.0038, 0.0038, 0.004, 10), 'steel', s * 0.015, 0.0, z, 0, 0, Math.PI / 2);
      }
    }
    // Steel pommel & lanyard ring
    add(rbox(0.03, 0.036, 0.018, 0.22), 'steel', 0, -0.002, 0.078, -0.2);
    add(new THREE.TorusGeometry(0.009, 0.0022, 6, 14), 'gunmetal', 0, -0.006, 0.094, 0, Math.PI / 2);

    // Gloved hand & forearm
    add(rbox(0.068, 0.072, 0.092, 0.38, 2), 'glove', 0.008, -0.012, 0.008);
    add(rbox(0.02, 0.056, 0.068, 0.35), 'gloveArmor', 0.038, -0.006, 0.008);
    for (let i = 0; i < 4; i++) {
      add(rbox(0.046, 0.016, 0.017, 0.4), 'glove', -0.008, -0.034, -0.026 + i * 0.021);
    }
    add(rbox(0.076, 0.072, 0.036, 0.35), 'gloveArmor', 0.022, -0.036, 0.088, -0.25, -0.1);
    add(rbox(0.078, 0.01, 0.02, 0.2), 'gloveTrim', 0.022, -0.002, 0.09, -0.25, -0.1);
    add(rbox(0.088, 0.084, 0.26, 0.38, 2), 'sleeve', 0.038, -0.072, 0.2, -0.28, -0.12);

    placeholder.dispose();
    root.add(muzzle);
    root.position.copy(basePos);
    root.rotation.copy(baseRot);
    return { root, muzzle, parts, basePos, baseRot };
  }

  if (id === 'glock18') {
    basePos = new THREE.Vector3(0.155, -0.15, -0.39);

    // Sculpted polymer lower frame with sloped dust cover & beavertail
    const framePts: Array<[number, number]> = [
      [-0.112, 0.004],
      [0.104, 0.004],
      [0.116, -0.008], // beavertail tang
      [0.098, -0.022],
      [0.032, -0.022],
      [-0.098, -0.020],
      [-0.112, -0.010],
    ];
    add(extrudeProfile(framePts, 0.035, 0.003, [], 5), 'accent');

    // Under-barrel tactical accessory rail slots
    for (let i = 0; i < 3; i++) {
      add(rbox(0.028, 0.005, 0.012, 0.15), 'gunmetal', 0, -0.022, -0.086 + i * 0.02);
    }

    // Hollow squared trigger guard + curved trigger + Glock safety blade
    addTriggerAssembly(-0.032, 0.036, -0.018, -0.056, 0.018, 0.0055, 'accent', true);
    add(rbox(0.003, 0.014, 0.006, 0.2), 'gunmetal', 0, -0.036, -0.001, -0.12);

    // Ergonomic angled grip with sculpted backstrap & flared magwell
    const gripPts: Array<[number, number]> = [
      [0.034, -0.018],
      [0.096, -0.018],
      [0.130, -0.134],
      [0.068, -0.140],
      [0.056, -0.098],
      [0.044, -0.056],
    ];
    add(extrudeProfile(gripPts, 0.035, 0.004, [], 5), 'furniture');
    // Textured side grip stipple panels & 3 front finger grooves
    for (const s of [-1, 1]) {
      add(rbox(0.003, 0.088, 0.038, 0.2), 'rubber', s * 0.017, -0.078, 0.082, -0.28);
      // Frame takedown & trigger pins
      add(cyl(0.0024, 0.0024, 0.003, 8), 'steel', s * 0.0175, -0.009, 0.024, 0, 0, Math.PI / 2);
      add(cyl(0.0022, 0.0022, 0.003, 8), 'steel', s * 0.0175, -0.009, -0.006, 0, 0, Math.PI / 2);
    }
    // Raised polymer stippling is actual low-poly relief, instanced to keep the viewmodel light.
    const stippleGeometry = new THREE.SphereGeometry(1, 5, 3);
    for (const side of [-1, 1]) {
      const columns = 7, rows = 9;
      const stipples = new THREE.InstancedMesh(stippleGeometry, fixed.rubber, columns * rows);
      const marker = new THREE.Object3D();
      let index = 0;
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          marker.position.set(side * 0.01845, -0.048 - row * 0.0063, 0.064 + column * 0.0054 + row * 0.0011);
          marker.scale.set(0.0012, 0.0012, 0.0012);
          marker.updateMatrix();
          stipples.setMatrixAt(index++, marker.matrix);
        }
      }
      stipples.instanceMatrix.needsUpdate = true;
      stipples.userData.rigMat = true;
      stipples.castShadow = true;
      root.add(stipples);
    }
    for (let i = 0; i < 3; i++) {
      add(rbox(0.028, 0.008, 0.008, 0.35), 'rubber', 0, -0.062 - i * 0.024, 0.046 + i * 0.007);
    }
    // Flared magwell collar & mag release / slide stop
    add(rbox(0.041, 0.013, 0.068, 0.22), 'gunmetal', 0, -0.136, 0.099, -0.26);
    add(rbox(0.006, 0.011, 0.014, 0.2), 'gunmetal', -0.018, -0.036, 0.042);
    add(rbox(0.005, 0.007, 0.028, 0.2), 'gunmetal', -0.0185, 0.001, 0.036);

    // Fixed inner barrel & recoil guide rod (revealed during blowback!)
    add(cyl(0.0095, 0.0095, 0.145, 16), 'metal', 0, 0.026, -0.056, Math.PI / 2);
    addMuzzleBore(0.026, -0.129, 0.0095, 0.006);
    add(cyl(0.0045, 0.0045, 0.022, 10), 'steel', 0, 0.008, -0.112, Math.PI / 2);
    // Chamber hood visible through ejection port
    add(rbox(0.026, 0.02, 0.044, 0.12), 'steel', 0.002, 0.03, 0.008);

    // Animated chamfered slide
    const slideGrp = new THREE.Group();
    slideGrp.position.set(0, 0.024, -0.004);
    slideGrp.userData.baseZ = -0.004;
    root.add(slideGrp);
    // Main slide body + beveled upper crown
    add(rbox(0.039, 0.036, 0.224, 0.14, 2), 'body', 0, -0.001, 0, 0, 0, 0, slideGrp);
    add(rbox(0.031, 0.011, 0.22, 0.22), 'body', 0, 0.018, 0, 0, 0, 0, slideGrp);
    // Recessed ejection port on right/top + extractor claw
    add(rbox(0.018, 0.016, 0.048, 0.08), 'bore', 0.012, 0.011, 0.01, 0, 0, 0, slideGrp);
    add(rbox(0.012, 0.012, 0.042, 0.12), 'steel', 0.011, 0.012, 0.01, 0, 0, 0, slideGrp);
    add(rbox(0.004, 0.006, 0.022, 0.15), 'gunmetal', 0.0195, 0.009, 0.038, 0, 0, 0, slideGrp);
    // Rear & front cocking serrations (move with slide!)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        add(rbox(0.0028, 0.024, 0.0038, 0.1), 'gunmetal', s * 0.0192, -0.001, 0.052 + i * 0.0075, 0, 0, 0, slideGrp);
      }
      for (let i = 0; i < 4; i++) {
        add(rbox(0.0024, 0.018, 0.0035, 0.1), 'gunmetal', s * 0.0192, -0.001, -0.088 + i * 0.0075, 0, 0, 0, slideGrp);
      }
    }
    // Iconic Glock-18 rear-left fire selector switch & dark slide backplate
    add(cyl(0.0075, 0.0075, 0.006, 12), 'gunmetal', -0.02, 0.008, 0.092, 0, 0, Math.PI / 2, slideGrp);
    add(rbox(0.008, 0.004, 0.014, 0.2), 'steel', -0.022, 0.008, 0.094, 0.4, 0, 0, slideGrp);
    add(rbox(0.026, 0.026, 0.004, 0.15), 'rubber', 0, 0.002, 0.112, 0, 0, 0, slideGrp);
    // U-notch rear sight with twin tritium dots + front post sight
    add(rbox(0.009, 0.011, 0.012, 0.15), 'gunmetal', -0.009, 0.027, 0.096, 0, 0, 0, slideGrp);
    add(rbox(0.009, 0.011, 0.012, 0.15), 'gunmetal', 0.009, 0.027, 0.096, 0, 0, 0, slideGrp);
    add(rbox(0.027, 0.005, 0.012, 0.12), 'gunmetal', 0, 0.023, 0.096, 0, 0, 0, slideGrp);
    add(rbox(0.0032, 0.0032, 0.002, 0.2), 'tritium', -0.009, 0.028, 0.1025, 0, 0, 0, slideGrp);
    add(rbox(0.0032, 0.0032, 0.002, 0.2), 'tritium', 0.009, 0.028, 0.1025, 0, 0, 0, slideGrp);
    add(rbox(0.007, 0.011, 0.013, 0.15), 'gunmetal', 0, 0.027, -0.098, 0, 0, 0, slideGrp);
    add(rbox(0.0035, 0.0035, 0.002, 0.2), 'tritium', 0, 0.028, -0.091, 0, 0, 0, slideGrp);
    slide = slideGrp;

    // Animated extended 20-rd magazine seated flush into flared magwell
    const magGrp = new THREE.Group();
    magGrp.position.set(0, -0.136, 0.10);
    magGrp.userData.baseY = -0.136;
    root.add(magGrp);
    add(rbox(0.029, 0.098, 0.048, 0.15), 'metal', 0, 0.034, -0.009, -0.28, 0, 0, magGrp);
    // Five recessed witness windows on each side make remaining rounds readable in the model.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const y = 0.066 - i * 0.014;
        add(rbox(0.001, 0.007, 0.012, 0.1), 'gunmetal', side * 0.0149, y, -0.009, -0.28, 0, 0, magGrp);
        add(rbox(0.001, 0.0044, 0.008, 0.1), 'bore', side * 0.0157, y, -0.009, -0.28, 0, 0, magGrp);
        add(rbox(0.0008, 0.0022, 0.0055, 0.1), 'brass', side * 0.0162, y, -0.009, -0.28, 0, 0, magGrp);
      }
    }
    add(rbox(0.036, 0.016, 0.06, 0.2), 'rubber', 0, -0.012, 0.003, -0.26, 0, 0, magGrp);
    mag = magGrp;

    addRightHand(0.002, -0.082, 0.082, true);
    muzzle.position.set(0, 0.026, -0.155);
  } else if (id === 'deagle') {
    basePos = new THREE.Vector3(0.165, -0.158, -0.43);

    // Heavy machined lower frame with angled dust cover & swept beavertail
    const framePts: Array<[number, number]> = [
      [-0.148, 0.008],
      [0.112, 0.008],
      [0.132, -0.002], // swept beavertail
      [0.116, -0.022],
      [0.042, -0.024],
      [-0.132, -0.022],
      [-0.148, -0.010],
    ];
    add(extrudeProfile(framePts, 0.043, 0.0035, [], 4.5), 'accent');
    // Under-barrel Picatinny rail
    addPicatinny(-0.024, -0.125, -0.052, 0.028, 0.015, root, 'gunmetal');

    // Hooked heavy hollow trigger guard + curved trigger
    addTriggerAssembly(-0.038, 0.042, -0.02, -0.064, 0.022, 0.0065, 'accent', true);

    // Wide ergonomic .50 AE grip + wraparound rubber panels & screws
    const gripPts: Array<[number, number]> = [
      [0.042, -0.02],
      [0.114, -0.02],
      [0.148, -0.152],
      [0.074, -0.158],
    ];
    add(extrudeProfile(gripPts, 0.042, 0.0045, [], 4.5), 'furniture');
    for (const s of [-1, 1]) {
      add(rbox(0.005, 0.108, 0.052, 0.25), 'rubber', s * 0.021, -0.088, 0.096, -0.25);
      add(cyl(0.0032, 0.0032, 0.004, 10), 'steel', s * 0.023, -0.052, 0.088, 0, 0, Math.PI / 2);
      add(cyl(0.0032, 0.0032, 0.004, 10), 'steel', s * 0.023, -0.122, 0.104, 0, 0, Math.PI / 2);
      // Frame takedown & slide stop pins
      add(cyl(0.0028, 0.0028, 0.004, 8), 'gunmetal', s * 0.0215, -0.008, -0.025, 0, 0, Math.PI / 2);
    }
    // Flared magwell & controls
    add(rbox(0.047, 0.014, 0.08, 0.2), 'metal', 0, -0.154, 0.111, -0.24);
    add(rbox(0.006, 0.009, 0.036, 0.2), 'gunmetal', -0.023, 0.004, 0.032);
    add(rbox(0.007, 0.012, 0.015, 0.2), 'gunmetal', -0.022, -0.038, 0.052);
    // Exposed spurred rear hammer
    add(rbox(0.012, 0.028, 0.02, 0.22), 'gunmetal', 0, 0.032, 0.128, -0.45);
    add(rbox(0.014, 0.008, 0.014, 0.2), 'steel', 0, 0.045, 0.136, -0.2);

    // Iconic fixed polygonal forward barrel shroud (triangular/stepped top!)
    add(rbox(0.046, 0.044, 0.165, 0.14, 2), 'body', 0, 0.029, -0.082);
    add(rbox(0.034, 0.016, 0.162, 0.24), 'body', 0, 0.052, -0.082);
    // Dual side gas-piston flutes along forward barrel
    for (const s of [-1, 1]) {
      add(rbox(0.004, 0.01, 0.115, 0.2), 'gunmetal', s * 0.0225, 0.036, -0.088);
      add(rbox(0.004, 0.006, 0.095, 0.2), 'bore', s * 0.023, 0.02, -0.092);
    }
    // Integral top Weaver/Picatinny barrel rail + tall front sight
    addPicatinny(0.061, -0.145, -0.018, 0.026, 0.022, root, 'metal');
    add(rbox(0.01, 0.014, 0.018, 0.15), 'gunmetal', 0, 0.068, -0.148);
    add(rbox(0.004, 0.004, 0.0025, 0.2), 'tritium', 0, 0.07, -0.138);
    // Massive crowned .50 AE muzzle & twin gas tube ports
    add(cyl(0.0165, 0.0155, 0.024, 18), 'metal', 0, 0.034, -0.172, Math.PI / 2);
    addMuzzleBore(0.034, -0.184, 0.0155, 0.0105);
    add(cyl(0.007, 0.007, 0.014, 12), 'gunmetal', 0, 0.012, -0.166, Math.PI / 2);

    // Animated massive rear slide with rotating-bolt chamber & wide serrations
    const slideGrp = new THREE.Group();
    slideGrp.position.set(0, 0.031, 0.056);
    slideGrp.userData.baseZ = 0.056;
    root.add(slideGrp);
    add(rbox(0.048, 0.046, 0.128, 0.14, 2), 'body', 0, 0, 0, 0, 0, 0, slideGrp);
    add(rbox(0.034, 0.014, 0.122, 0.22), 'body', 0, 0.021, 0.002, 0, 0, 0, slideGrp);
    // Recessed ejection port + polished steel bolt
    add(rbox(0.024, 0.02, 0.056, 0.1), 'bore', 0.013, 0.012, -0.024, 0, 0, 0, slideGrp);
    add(cyl(0.011, 0.011, 0.052, 14), 'steel', 0.008, 0.011, -0.024, Math.PI / 2, 0, 0, slideGrp);
    // Wide angled rear cocking serrations + ambidextrous safety levers
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        add(rbox(0.0035, 0.028, 0.0045, 0.12), 'gunmetal', s * 0.0238, -0.002, 0.014 + i * 0.0082, -0.22, 0, 0, slideGrp);
      }
      add(rbox(0.007, 0.008, 0.024, 0.25), 'gunmetal', s * 0.025, 0.012, 0.048, 0.18, 0, 0, slideGrp);
    }
    // Combat rear notch sight with twin tritium dots
    add(rbox(0.011, 0.014, 0.015, 0.15), 'gunmetal', -0.011, 0.033, 0.05, 0, 0, 0, slideGrp);
    add(rbox(0.011, 0.014, 0.015, 0.15), 'gunmetal', 0.011, 0.033, 0.05, 0, 0, 0, slideGrp);
    add(rbox(0.032, 0.006, 0.015, 0.12), 'gunmetal', 0, 0.028, 0.05, 0, 0, 0, slideGrp);
    add(rbox(0.0035, 0.0035, 0.002, 0.2), 'tritium', -0.011, 0.034, 0.058, 0, 0, 0, slideGrp);
    add(rbox(0.0035, 0.0035, 0.002, 0.2), 'tritium', 0.011, 0.034, 0.058, 0, 0, 0, slideGrp);
    slide = slideGrp;

    // Animated .50 AE magazine
    const magGrp = new THREE.Group();
    magGrp.position.set(0, -0.158, 0.112);
    magGrp.userData.baseY = -0.158;
    root.add(magGrp);
    add(rbox(0.031, 0.1, 0.052, 0.14), 'metal', 0, 0.034, -0.009, -0.25, 0, 0, magGrp);
    add(rbox(0.037, 0.014, 0.064, 0.2), 'gunmetal', 0, -0.012, 0.002, -0.22, 0, 0, magGrp);
    mag = magGrp;

    addRightHand(0.004, -0.092, 0.095, true);
    muzzle.position.set(0, 0.034, -0.21);
  } else if (id === 'mp9') {
    basePos = new THREE.Vector3(0.175, -0.165, -0.45);

    // Layered compact upper receiver with chamfered shoulders
    add(rbox(0.054, 0.058, 0.33, 0.14, 2), 'body', 0, 0.018, -0.03);
    add(rbox(0.044, 0.016, 0.322, 0.22), 'body', 0, 0.048, -0.03);
    // Side receiver stiffening ribs & recessed cooling slots
    for (const s of [-1, 1]) {
      add(rbox(0.004, 0.012, 0.26, 0.2), 'accent', s * 0.027, 0.004, -0.03);
      for (let i = 0; i < 4; i++) {
        add(rbox(0.003, 0.009, 0.018, 0.15), 'bore', s * 0.027, 0.028, -0.155 + i * 0.026);
      }
      // Takedown pins
      add(cyl(0.0032, 0.0032, 0.004, 10), 'steel', s * 0.0275, -0.008, 0.105, 0, 0, Math.PI / 2);
      add(cyl(0.0032, 0.0032, 0.004, 10), 'steel', s * 0.0275, -0.008, -0.16, 0, 0, Math.PI / 2);
    }
    // Recessed ejection port & bolt face + brass hint
    add(rbox(0.012, 0.022, 0.068, 0.1), 'bore', 0.023, 0.024, 0.012);
    add(rbox(0.008, 0.016, 0.052, 0.12), 'steel', 0.021, 0.024, 0.018);
    // Rear T-charging handle
    add(rbox(0.042, 0.012, 0.022, 0.25), 'gunmetal', 0, 0.042, 0.144);
    add(rbox(0.018, 0.01, 0.02, 0.15), 'steel', 0, 0.042, 0.132);

    // Full-length top Picatinny rail + compact micro reflex optic + backup iron sights
    addPicatinny(0.058, -0.18, 0.12, 0.032, 0.013, root, 'gunmetal');
    // Micro reflex sight base & open protective hood
    add(rbox(0.034, 0.012, 0.068, 0.18), 'gunmetal', 0, 0.068, 0.01);
    add(rbox(0.0045, 0.03, 0.052, 0.18), 'gunmetal', -0.015, 0.088, 0.008);
    add(rbox(0.0045, 0.03, 0.052, 0.18), 'gunmetal', 0.015, 0.088, 0.008);
    add(rbox(0.034, 0.0045, 0.048, 0.18), 'gunmetal', 0, 0.102, 0.008);
    add(new THREE.PlaneGeometry(0.025, 0.024), 'reflex', 0, 0.087, -0.006, 0.12);
    add(new THREE.CircleGeometry(0.0022, 8), 'tritium', 0, 0.087, -0.004);
    // Low backup front & rear iron sights
    add(rbox(0.022, 0.012, 0.012, 0.15), 'gunmetal', 0, 0.069, 0.112);
    add(rbox(0.01, 0.014, 0.012, 0.15), 'gunmetal', 0, 0.07, -0.172);
    // Right-side compact tactical rail + laser module
    add(rbox(0.008, 0.018, 0.085, 0.15), 'gunmetal', 0.03, 0.016, -0.12);
    add(rbox(0.02, 0.022, 0.062, 0.22), 'rubber', 0.041, 0.016, -0.125);
    add(cyl(0.0055, 0.0055, 0.01, 10), 'lens', 0.041, 0.016, -0.158, Math.PI / 2);

    // Sculpted lower polymer housing
    const lowerPts: Array<[number, number]> = [
      [-0.19, -0.008],
      [0.128, -0.008],
      [0.118, -0.036],
      [-0.168, -0.038],
      [-0.19, -0.024],
    ];
    add(extrudeProfile(lowerPts, 0.048, 0.003, [], 4.5), 'furniture');
    // Cross-bolt safety & bolt release
    add(cyl(0.0045, 0.0045, 0.056, 10), 'gunmetal', 0, -0.024, 0.026, 0, 0, Math.PI / 2);

    // Hollow trigger guard + trigger
    addTriggerAssembly(-0.048, 0.024, -0.034, -0.072, 0.022, 0.006, 'furniture', true);

    // Contoured pistol grip (houses magwell) + flared lip
    const gripPts: Array<[number, number]> = [
      [0.022, -0.032],
      [0.084, -0.032],
      [0.106, -0.138],
      [0.042, -0.142],
    ];
    add(extrudeProfile(gripPts, 0.041, 0.004, [], 4.5), 'furniture');
    for (const s of [-1, 1]) {
      add(rbox(0.0035, 0.078, 0.038, 0.2), 'rubber', s * 0.0205, -0.088, 0.064, -0.18);
    }
    add(rbox(0.046, 0.013, 0.07, 0.2), 'gunmetal', 0, -0.14, 0.074, -0.16);

    // Iconic angled integrated vertical foregrip with ribs & handstop
    const fgPts: Array<[number, number]> = [
      [-0.172, -0.034],
      [-0.118, -0.034],
      [-0.108, -0.122],
      [-0.144, -0.122],
      [-0.158, -0.058],
      [-0.182, -0.048],
    ];
    add(extrudeProfile(fgPts, 0.032, 0.0035, [], 5), 'furniture');
    for (let i = 0; i < 4; i++) {
      add(rbox(0.034, 0.005, 0.032, 0.2), 'rubber', 0, -0.062 - i * 0.015, -0.133 + i * 0.003);
    }

    // Animated 30-rd straight SMG magazine with ribs, witness brass & baseplate
    const magGrp = new THREE.Group();
    magGrp.position.set(0, -0.155, 0.076);
    magGrp.userData.baseY = -0.155;
    root.add(magGrp);
    add(rbox(0.029, 0.165, 0.044, 0.14), 'metal', 0, -0.01, 0, -0.18, 0, 0, magGrp);
    add(rbox(0.031, 0.12, 0.01, 0.15), 'brass', 0, -0.012, 0.004, -0.18, 0, 0, magGrp);
    add(rbox(0.034, 0.014, 0.052, 0.2), 'rubber', 0, -0.092, 0.015, -0.18, 0, 0, magGrp);
    mag = magGrp;

    // Threaded 3-lug barrel + compact ported tactical suppressor/flash hider
    add(cyl(0.018, 0.0155, 0.032, 16), 'gunmetal', 0, 0.016, -0.208, Math.PI / 2);
    add(cyl(0.013, 0.013, 0.055, 16), 'metal', 0, 0.016, -0.24, Math.PI / 2);
    // Knurled locking collar + compact tactical suppressor shroud
    add(cyl(0.022, 0.022, 0.022, 18), 'gunmetal', 0, 0.016, -0.258, Math.PI / 2);
    add(cyl(0.02, 0.02, 0.088, 20), 'accent', 0, 0.016, -0.308, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      add(new THREE.TorusGeometry(0.0205, 0.0018, 6, 20), 'gunmetal', 0, 0.016, -0.278 - i * 0.018);
    }
    addMuzzleBore(0.016, -0.352, 0.02, 0.0085);

    // Skeletonized rear side-folding stock with hinge & rubber buttpad
    add(rbox(0.044, 0.048, 0.024, 0.2), 'gunmetal', 0, 0.012, 0.14);
    const stockOuter: Array<[number, number]> = [
      [0.145, 0.028],
      [0.31, 0.024],
      [0.31, -0.068],
      [0.285, -0.068],
      [0.145, -0.008],
    ];
    const stockHole: Array<[number, number]> = [
      [0.172, 0.014],
      [0.286, 0.011],
      [0.286, -0.048],
      [0.172, -0.002],
    ];
    add(extrudeProfile(stockOuter, 0.018, 0.002, [stockHole], 4), 'accent');
    add(rbox(0.024, 0.098, 0.016, 0.25), 'rubber', 0, -0.022, 0.316);

    addRightHand(0.006, -0.088, 0.062, false);
    addSupportArm(-0.132, -0.078, true);
    muzzle.position.set(0, 0.016, -0.375);
  } else if (id === 'ak47') {
    basePos = new THREE.Vector3(0.178, -0.172, -0.48);

    // Stamped steel receiver + beveled bottom + magwell dimples & rivets
    add(rbox(0.052, 0.068, 0.33, 0.12, 2), 'body', 0, 0.01, 0.02);
    // Curved ribbed AK dust cover + rear recoil-spring latch button
    add(rbox(0.046, 0.026, 0.295, 0.32, 2), 'body', 0, 0.052, 0.026);
    for (let i = 0; i < 4; i++) {
      add(rbox(0.0485, 0.008, 0.012, 0.25), 'metal', 0, 0.058, -0.055 + i * 0.055);
    }
    add(rbox(0.013, 0.009, 0.009, 0.2), 'gunmetal', 0, 0.048, 0.175);

    // Receiver rivets, magwell dimples, left dovetail optic rail & right fire selector
    for (const s of [-1, 1]) {
      add(rbox(0.003, 0.014, 0.042, 0.25), 'gunmetal', s * 0.026, -0.004, -0.055);
      for (const [ry, rz] of [[0.024, -0.118], [0.004, -0.118], [0.024, 0.155], [-0.008, 0.155], [0.002, 0.068], [0.002, 0.025]]) {
        add(cyl(0.0028, 0.0028, 0.0035, 8), 'steel', s * 0.0265, ry, rz, 0, 0, Math.PI / 2);
      }
    }
    // Left-side Warsaw-pact dovetail rail (visible in first-person!)
    add(rbox(0.007, 0.022, 0.115, 0.15), 'gunmetal', -0.0285, 0.014, 0.068);
    add(rbox(0.009, 0.006, 0.11, 0.15), 'metal', -0.0295, 0.023, 0.068);
    add(rbox(0.009, 0.006, 0.11, 0.15), 'metal', -0.0295, 0.005, 0.068);
    // Right-side iconic AK fire selector lever
    add(rbox(0.005, 0.012, 0.125, 0.2), 'gunmetal', 0.028, 0.016, 0.075, -0.08);
    add(rbox(0.009, 0.01, 0.02, 0.2), 'steel', 0.03, 0.01, 0.018);

    // Recessed ejection port + animated bolt carrier & upturned charging handle
    add(rbox(0.014, 0.02, 0.115, 0.08), 'bore', 0.02, 0.034, -0.028);
    const boltSlide = new THREE.Group();
    boltSlide.position.set(0, 0.034, -0.025);
    boltSlide.userData.baseZ = -0.025;
    root.add(boltSlide);
    add(rbox(0.018, 0.018, 0.098, 0.15), 'steel', 0.016, 0, 0, 0, 0, 0, boltSlide);
    add(cyl(0.0055, 0.0055, 0.032, 10), 'steel', 0.034, 0.004, -0.018, 0, 0, Math.PI / 2 - 0.28, boltSlide);
    add(new THREE.SphereGeometry(0.0072, 10, 8), 'steel', 0.049, 0.009, -0.018, 0, 0, 0, boltSlide);
    slide = boltSlide;

    // Flared magwell collar, paddle mag release, hollow trigger guard & curved trigger
    add(rbox(0.056, 0.014, 0.092, 0.18), 'gunmetal', 0, -0.024, -0.055);
    add(rbox(0.014, 0.028, 0.01, 0.2), 'gunmetal', 0, -0.038, -0.004, -0.2);
    addTriggerAssembly(0.002, 0.082, -0.022, -0.062, 0.02, 0.0055, 'gunmetal', false);

    // Sculpted ergonomic pistol grip with ferrule & textured side panels
    const gripPts: Array<[number, number]> = [
      [0.082, -0.022],
      [0.136, -0.022],
      [0.172, -0.132],
      [0.118, -0.138],
      [0.102, -0.082],
    ];
    add(extrudeProfile(gripPts, 0.038, 0.0045, [], 4.2), 'furniture');
    add(rbox(0.04, 0.01, 0.056, 0.15), 'gunmetal', 0, -0.026, 0.11);
    for (const s of [-1, 1]) {
      add(rbox(0.003, 0.072, 0.032, 0.2), 'rubber', s * 0.019, -0.082, 0.128, -0.3);
    }

    // Iconic sculpted tapered AK buttstock with steel tang, sling swivel & ribbed buttplate
    const stockPts: Array<[number, number]> = [
      [0.178, 0.036],
      [0.245, 0.028],
      [0.445, 0.006],
      [0.442, -0.112],
      [0.265, -0.046],
      [0.178, -0.02],
    ];
    add(extrudeProfile(stockPts, 0.042, 0.0055, [], 3.0), 'furniture');
    add(rbox(0.024, 0.008, 0.045, 0.15), 'gunmetal', 0, 0.036, 0.198, -0.12);
    add(rbox(0.044, 0.122, 0.014, 0.22), 'rubber', 0, -0.053, 0.447);
    add(new THREE.TorusGeometry(0.009, 0.0022, 6, 12), 'gunmetal', -0.024, -0.032, 0.36, 0, Math.PI / 2);

    // Smoothly curved 7.62x39 banana magazine with spine, ribs & floorplate
    const magGrp = new THREE.Group();
    magGrp.position.set(0, -0.026, -0.055);
    magGrp.userData.baseY = -0.026;
    root.add(magGrp);
    const magPts: Array<[number, number]> = [
      [-0.038, 0.004],
      [0.036, 0.004],
      [0.028, -0.068],
      [0.004, -0.136],
      [-0.036, -0.198],
      [-0.098, -0.172],
      [-0.064, -0.116],
      [-0.045, -0.056],
    ];
    add(extrudeProfile(magPts, 0.031, 0.003, [], 4.0), 'accent', 0, 0, 0, 0, 0, 0, magGrp);
    // Stamped magazine side ribs & baseplate
    for (const s of [-1, 1]) {
      add(rbox(0.0025, 0.068, 0.008, 0.2), 'gunmetal', s * 0.0155, -0.062, -0.012, 0.24, 0, 0, magGrp);
      add(rbox(0.0025, 0.065, 0.008, 0.2), 'gunmetal', s * 0.0155, -0.128, -0.036, 0.48, 0, 0, magGrp);
    }
    add(rbox(0.034, 0.011, 0.068, 0.2), 'gunmetal', 0, -0.186, -0.068, 0.4, 0, 0, magGrp);
    mag = magGrp;

    // Rear tangent sight block + elevated graduated sight leaf (U-notch)
    add(rbox(0.044, 0.032, 0.062, 0.15), 'gunmetal', 0, 0.048, -0.138);
    add(rbox(0.028, 0.008, 0.068, 0.15), 'metal', 0, 0.068, -0.128, -0.08);
    add(rbox(0.032, 0.01, 0.014, 0.15), 'steel', 0, 0.069, -0.135);
    add(rbox(0.008, 0.009, 0.008, 0.12), 'gunmetal', -0.009, 0.073, -0.098);
    add(rbox(0.008, 0.009, 0.008, 0.12), 'gunmetal', 0.009, 0.073, -0.098);

    // Contoured lower & upper handguard with palm swell, cooling vents & steel ferrules
    add(rbox(0.054, 0.046, 0.205, 0.22, 2), 'furniture', 0, 0.004, -0.248);
    add(rbox(0.06, 0.026, 0.115, 0.35), 'furniture', 0, 0.002, -0.242); // palm swell
    add(rbox(0.042, 0.026, 0.185, 0.32, 2), 'furniture', 0, 0.047, -0.242);
    // Dark cooling-vent gap & side vents
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        add(rbox(0.004, 0.008, 0.032, 0.2), 'bore', s * 0.023, 0.03, -0.195 - i * 0.048);
      }
    }
    // Front & rear steel handguard retainer ferrules + sling loop
    add(rbox(0.056, 0.05, 0.018, 0.16), 'gunmetal', 0, 0.005, -0.352);
    add(rbox(0.055, 0.052, 0.016, 0.16), 'gunmetal', 0, 0.006, -0.148);
    add(rbox(0.045, 0.028, 0.014, 0.18), 'gunmetal', 0, 0.047, -0.336);
    add(new THREE.TorusGeometry(0.008, 0.002, 6, 12), 'gunmetal', -0.032, 0.004, -0.352, 0, Math.PI / 2);

    // Gas tube, 45-degree angled gas block, stepped barrel & cleaning rod
    add(cyl(0.0115, 0.0115, 0.165, 14), 'metal', 0, 0.047, -0.415, Math.PI / 2);
    const gasBlockPts: Array<[number, number]> = [
      [-0.472, 0.002],
      [-0.512, 0.002],
      [-0.512, 0.026],
      [-0.486, 0.058],
      [-0.464, 0.058],
      [-0.472, 0.024],
    ];
    add(extrudeProfile(gasBlockPts, 0.026, 0.002, [], 5), 'gunmetal');
    add(cyl(0.0145, 0.013, 0.33, 18), 'metal', 0, 0.014, -0.505, Math.PI / 2);
    // Under-barrel cleaning rod
    add(cyl(0.0036, 0.0036, 0.285, 8), 'steel', 0, -0.005, -0.495, Math.PI / 2);

    // Hooded front sight tower + post + protective ring
    const fsPts: Array<[number, number]> = [
      [-0.602, 0.002],
      [-0.638, 0.002],
      [-0.634, 0.052],
      [-0.614, 0.052],
    ];
    add(extrudeProfile(fsPts, 0.022, 0.002, [], 5), 'gunmetal');
    add(new THREE.TorusGeometry(0.013, 0.0026, 6, 16), 'gunmetal', 0, 0.058, -0.624);
    add(cyl(0.0022, 0.0026, 0.014, 8), 'steel', 0, 0.056, -0.624);

    // Ported tactical AK-74M/AK-47 style muzzle brake with hollow bore
    add(cyl(0.016, 0.016, 0.014, 16), 'gunmetal', 0, 0.014, -0.652, Math.PI / 2);
    add(cyl(0.0175, 0.0165, 0.056, 16), 'gunmetal', 0, 0.014, -0.684, Math.PI / 2);
    for (const s of [-1, 1]) {
      add(rbox(0.005, 0.014, 0.022, 0.12), 'bore', s * 0.016, 0.014, -0.678);
    }
    addMuzzleBore(0.014, -0.712, 0.0175, 0.0095);

    addRightHand(0.006, -0.082, 0.122, false);
    addSupportArm(-0.235, -0.028, false);
    muzzle.position.set(0, 0.014, -0.735);
  } else {
    // AWP — iconic Arctic Warfare precision sniper with true thumbhole stock!
    basePos = new THREE.Vector3(0.188, -0.182, -0.53);

    // Sculpted one-piece chassis + tapered fore-end + real thumbhole buttstock
    const chassisPts: Array<[number, number]> = [
      [-0.535, 0.022],
      [-0.31, 0.028],
      [0.165, 0.03],
      [0.478, 0.028],
      [0.478, -0.118],
      [0.375, -0.112],
      [0.305, -0.088],
      [0.185, -0.122], // bottom of pistol grip
      [0.135, -0.118],
      [0.112, -0.042],
      [-0.125, -0.044],
      [-0.31, -0.032],
      [-0.52, -0.018],
    ];
    const thumbHole: Array<[number, number]> = [
      [0.192, 0.002],
      [0.315, 0.002],
      [0.302, -0.056],
      [0.212, -0.072],
      [0.182, -0.034],
    ];
    add(extrudeProfile(chassisPts, 0.056, 0.0055, [thumbHole], 2.5), 'body');

    // Layered fore-end grip panels, cooling slots & iconic 6-bolt AWP chassis screws
    add(rbox(0.06, 0.032, 0.22, 0.22), 'furniture', 0, 0.0, -0.4);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        add(rbox(0.003, 0.01, 0.028, 0.2), 'bore', s * 0.0295, 0.002, -0.47 + i * 0.046);
      }
      for (const [by, bz] of [[-0.006, -0.26], [-0.008, -0.14], [-0.008, 0.06], [-0.008, 0.14], [-0.022, 0.37], [-0.072, 0.42]]) {
        add(cyl(0.0042, 0.0042, 0.004, 10), 'gunmetal', s * 0.0285, by, bz, 0, 0, Math.PI / 2);
        add(cyl(0.0022, 0.0022, 0.005, 8), 'steel', s * 0.029, by, bz, 0, 0, Math.PI / 2);
      }
      // Textured pistol-grip strip
      add(rbox(0.003, 0.07, 0.034, 0.2), 'rubber', s * 0.028, -0.074, 0.156, -0.25);
    }

    // Adjustable cheek riser with twin vertical steel posts & thumbscrews
    add(rbox(0.052, 0.026, 0.15, 0.34, 2), 'rubber', 0, 0.052, 0.345);
    add(cyl(0.005, 0.005, 0.022, 10), 'steel', 0, 0.034, 0.305);
    add(cyl(0.005, 0.005, 0.022, 10), 'steel', 0, 0.034, 0.385);
    add(cyl(0.008, 0.008, 0.01, 10), 'gunmetal', -0.031, 0.012, 0.345, 0, 0, Math.PI / 2);

    // Stacked buttstock length-of-pull spacers + thick ribbed rubber recoil pad
    add(rbox(0.056, 0.144, 0.012, 0.15), 'gunmetal', 0, -0.045, 0.486);
    add(rbox(0.058, 0.148, 0.022, 0.24), 'rubber', 0, -0.045, 0.502);
    // Rear sling swivel
    add(new THREE.TorusGeometry(0.009, 0.0024, 6, 12), 'gunmetal', -0.031, -0.092, 0.44, 0, Math.PI / 2);

    // Hollow trigger guard + precision flat trigger + flared magwell & latch
    addTriggerAssembly(0.026, 0.114, -0.038, -0.08, 0.024, 0.006, 'gunmetal', true);
    add(rbox(0.06, 0.018, 0.122, 0.18), 'gunmetal', 0, -0.046, -0.04);
    add(rbox(0.016, 0.022, 0.012, 0.2), 'steel', 0, -0.058, 0.022);

    // Animated ribbed .338 box magazine
    const magGrp = new THREE.Group();
    magGrp.position.set(0, -0.086, -0.04);
    magGrp.userData.baseY = -0.086;
    root.add(magGrp);
    add(rbox(0.04, 0.088, 0.104, 0.14), 'metal', 0, 0, 0, 0, 0, 0, magGrp);
    for (const s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        add(rbox(0.003, 0.065, 0.008, 0.2), 'gunmetal', s * 0.0205, 0, i * 0.028, 0, 0, 0, magGrp);
      }
    }
    add(rbox(0.044, 0.012, 0.11, 0.18), 'rubber', 0, -0.044, 0, 0, 0, 0, magGrp);
    mag = magGrp;

    // Stepped machined steel receiver + ejection port + polished bolt body + Picatinny rail
    add(rbox(0.05, 0.05, 0.295, 0.18, 2), 'accent', 0, 0.046, 0.015);
    add(rbox(0.016, 0.022, 0.095, 0.1), 'bore', 0.02, 0.05, -0.015);
    add(cyl(0.012, 0.012, 0.24, 16), 'steel', 0.004, 0.048, 0.03, Math.PI / 2);
    add(cyl(0.016, 0.014, 0.036, 14), 'gunmetal', 0, 0.048, 0.175, Math.PI / 2); // rear bolt shroud
    addPicatinny(0.073, -0.125, 0.14, 0.03, 0.014, root, 'gunmetal');

    // Animated swept bolt handle with tactical teardrop/spherical knob
    const boltGrp = new THREE.Group();
    boltGrp.position.set(0.024, 0.05, 0.095);
    boltGrp.userData.baseZ = 0.095;
    root.add(boltGrp);
    add(cyl(0.0055, 0.006, 0.058, 10), 'steel', 0.024, -0.008, 0.006, 0.18, 0, Math.PI / 2.35, boltGrp);
    add(new THREE.SphereGeometry(0.0135, 14, 10), 'rubber', 0.05, -0.018, 0.012, 0, 0, 0, boltGrp);
    bolt = boltGrp;

    // Continuous heavy free-floating fluted barrel (seated straight into receiver, zero gap!)
    add(cyl(0.024, 0.025, 0.036, 18), 'gunmetal', 0, 0.042, -0.148, Math.PI / 2); // barrel nut
    add(cyl(0.021, 0.0165, 0.78, 20), 'metal', 0, 0.042, -0.535, Math.PI / 2);
    // 6 longitudinal barrel flutes
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(rbox(0.0032, 0.0032, 0.48, 0.1), 'bore', Math.cos(a) * 0.0182, 0.042 + Math.sin(a) * 0.0182, -0.52);
    }
    // Iconic dual-chamber rectangular slotted AWP muzzle brake + hollow bore
    add(cyl(0.02, 0.02, 0.018, 16), 'gunmetal', 0, 0.042, -0.922, Math.PI / 2);
    add(rbox(0.044, 0.038, 0.092, 0.18, 2), 'gunmetal', 0, 0.042, -0.972);
    for (const s of [-1, 1]) {
      add(rbox(0.006, 0.022, 0.024, 0.1), 'bore', s * 0.0205, 0.042, -0.952);
      add(rbox(0.006, 0.022, 0.024, 0.1), 'bore', s * 0.0205, 0.042, -0.988);
    }
    addMuzzleBore(0.042, -1.018, 0.017, 0.0105);

    // High-power telescopic sniper scope (tube, stepped bells, sunshade, 3 turrets, rings, lenses)
    add(cyl(0.023, 0.023, 0.34, 20), 'scope', 0, 0.112, -0.015, Math.PI / 2);
    // Objective bell + extended sunshade (remember rotateX(PI/2) puts radiusTop at +Z, radiusBottom at -Z!)
    add(cyl(0.023, 0.036, 0.095, 22), 'scope', 0, 0.112, -0.22, Math.PI / 2);
    add(cyl(0.0365, 0.0365, 0.06, 22), 'gunmetal', 0, 0.112, -0.292, Math.PI / 2);
    add(new THREE.TorusGeometry(0.0355, 0.0028, 8, 22), 'rubber', 0, 0.112, -0.322);
    // Ocular bell + magnification ring + throw lever + rubber eyepiece
    add(cyl(0.029, 0.023, 0.075, 20), 'scope', 0, 0.112, 0.175, Math.PI / 2);
    add(cyl(0.031, 0.031, 0.024, 20), 'gunmetal', 0, 0.112, 0.145, Math.PI / 2);
    add(rbox(0.007, 0.018, 0.01, 0.25), 'steel', -0.026, 0.132, 0.145, 0, 0, 0.65); // zoom throw lever
    add(new THREE.TorusGeometry(0.0285, 0.0032, 8, 20), 'rubber', 0, 0.112, 0.212);
    // Center turret saddle + elevation (top), windage (right), parallax (left) turrets
    add(rbox(0.052, 0.05, 0.052, 0.22), 'gunmetal', 0, 0.112, -0.01);
    add(cyl(0.015, 0.016, 0.026, 16), 'gunmetal', 0, 0.146, -0.01);
    add(new THREE.TorusGeometry(0.0155, 0.0018, 6, 16), 'brass', 0, 0.14, -0.01, Math.PI / 2);
    add(cyl(0.014, 0.015, 0.024, 16), 'gunmetal', 0.035, 0.112, -0.01, 0, 0, Math.PI / 2);
    add(cyl(0.014, 0.015, 0.022, 16), 'gunmetal', -0.034, 0.112, -0.01, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(0.0145, 0.0016, 6, 16), 'brass', -0.03, 0.112, -0.01, 0, Math.PI / 2);
    // Heavy-duty dual-ring scope mounts with curved clamp rings & side bolts
    for (const rz of [-0.095, 0.075]) {
      add(rbox(0.042, 0.032, 0.028, 0.16), 'gunmetal', 0, 0.088, rz);
      add(new THREE.TorusGeometry(0.0255, 0.0055, 8, 20), 'gunmetal', 0, 0.112, rz);
      for (const s of [-1, 1]) {
        add(cyl(0.003, 0.003, 0.006, 8), 'steel', s * 0.022, 0.082, rz, 0, 0, Math.PI / 2);
      }
    }
    // Curved anti-reflective coated lenses seated cleanly inside front/rear bezels
    const frontLens = add(new THREE.SphereGeometry(0.033, 18, 12), 'lens', 0, 0.112, -0.322);
    frontLens.scale.z = 0.12;
    const rearLens = add(new THREE.SphereGeometry(0.0255, 18, 12), 'lens', 0, 0.112, 0.213);
    rearLens.scale.z = 0.12;

    // Front bipod pivot block + folded telescoping bipod legs with rubber feet
    add(rbox(0.042, 0.026, 0.042, 0.2), 'gunmetal', 0, -0.026, -0.525);
    for (const s of [-1, 1]) {
      add(cyl(0.0075, 0.0075, 0.12, 10), 'gunmetal', s * 0.024, -0.038, -0.46, Math.PI / 2.08, 0, -s * 0.08);
      add(cyl(0.0055, 0.0055, 0.085, 10), 'steel', s * 0.028, -0.044, -0.375, Math.PI / 2.08, 0, -s * 0.08);
      add(cyl(0.011, 0.009, 0.024, 10), 'rubber', s * 0.03, -0.048, -0.33, Math.PI / 2.08, 0, -s * 0.08);
    }

    addRightHand(0.006, -0.075, 0.155, false);
    addSupportArm(-0.26, -0.036, false);
    muzzle.position.set(0, 0.042, -1.045);
  }

  placeholder.dispose();
  root.add(muzzle);
  root.position.copy(basePos);
  root.rotation.copy(baseRot);

  return { root, muzzle, slide, mag, bolt, parts, basePos, baseRot };
}
