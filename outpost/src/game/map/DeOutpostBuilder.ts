import * as THREE from 'three';
import type { BoxCollider, MapBuildResult, ZoneRect } from '../types';
import { createMapTextures } from './MapTextures';
import { desertSky, SurfaceLibrary } from '../render/SurfaceLibrary';
import { dressFacility } from './SetDressing';

/**
 * Builds the three connected lanes of the original Outpost arena
 * with industrial desert cargo atmosphere, crisp sunlight/shadows, and high-contrast
 * wall values for effortless silhouette readability.
 *
 * Coordinate convention:
 *   X: -40 (West / B Site)  ->  +40 (East / A Site)
 *   Z: -38 (North / CT)     ->  +38 (South / T)
 *   Y:   0 (Ground)         ->  +Y (Up)
 */
export function buildDeOutpost(scene: THREE.Scene): MapBuildResult {
  const tex = createMapTextures();
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const raycastMeshes: THREE.Object3D[] = [];
  const radarBlocks: MapBuildResult['radarBlocks'] = [];

  desertSky(scene, group);
  scene.fog = new THREE.FogExp2(0xffdeaf, 0.007);

  // ---- Lighting: Crisp High-Contrast Desert Sun ----
  const hemi = new THREE.HemisphereLight(0xc4e2ff, 0xc89e79, 1.4);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2be, 3.14);
  sun.position.set(-44, 62, -45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 180;
  const d = 52;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.2;
  group.add(sun);

  // Cool sky bounce fill from opposite azimuth so shadows stay crisp yet readable
  const fill = new THREE.DirectionalLight(0x9bc2e8, 0.42);
  fill.position.set(40, 28, 35);
  group.add(fill);

  const surfaces = new SurfaceLibrary();
  const makeMat = surfaces.material;

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    mat: THREE.Material,
    opts?: {
      collide?: boolean;
      shadow?: boolean;
      radar?: MapBuildResult['radarBlocks'][number]['kind'];
      tag?: string;
    }
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
    mesh.position.set(x, y + h / 2, z);
    const cast = opts?.shadow !== false;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (opts?.collide !== false) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: y,
        maxY: y + h,
        minZ: z - depth / 2,
        maxZ: z + depth / 2,
        tag: opts?.tag,
      });
      raycastMeshes.push(mesh);
    }
    if (opts?.radar) {
      radarBlocks.push({ x: x - w / 2, z: z - depth / 2, w, d: depth, kind: opts.radar });
    }
    return mesh;
  };

  // Architectural wall with dark concrete baseboard & top parapet cap for CS2 silhouette contrast
  const addArchWall = (
    x: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    style: 'sandstone' | 'concrete' = 'sandstone',
    radar: MapBuildResult['radarBlocks'][number]['kind'] = 'wall'
  ) => {
    const baseTex = style === 'sandstone' ? tex.wallSandstone : tex.wallConcrete;
    const tileX = Math.max(w, depth) / 4;
    const tileY = h / 4;
    addBox(x, 0, z, w, h, depth, makeMat(baseTex, tileX, tileY, 0.9, 0.02), { radar, tag: 'building' });
    // Crisp dark trim baseboard (visual only, slightly wider)
    const trimMat = makeMat(tex.wallTrim, tileX, 1, 0.8, 0.19, 0x55636d);
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.42, depth + 0.08), trimMat);
    base.position.set(x, 0.21, z);
    base.receiveShadow = true;
    group.add(base);
    // Top roof cornice lip
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.22, depth + 0.16), trimMat);
    cap.position.set(x, h + 0.11, z);
    cap.castShadow = true;
    group.add(cap);
  };

  const addDecal = (
    texture: THREE.CanvasTexture,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotX = -Math.PI / 2,
    rotY = 0
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        roughness: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    m.position.set(x, y, z);
    m.rotation.set(rotX, rotY, 0);
    m.receiveShadow = true;
    group.add(m);
  };

  const addWallSign = (
    texture: THREE.CanvasTexture,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 0.65 })
    );
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
  };

  // ---- Main Ground & Asphalt Aprons ----
  const mainFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 76),
    makeMat(tex.sandGround, 20, 19, 0.93)
  );
  mainFloor.rotation.x = -Math.PI / 2;
  mainFloor.receiveShadow = true;
  group.add(mainFloor);
  raycastMeshes.push(mainFloor);

  // Industrial asphalt strips for Mid road & CT/T aprons (visual lane clarity)
  const addAsphalt = (x: number, z: number, w: number, depth: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, depth),
      makeMat(tex.asphaltGround, w / 4, depth / 4, 0.92)
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.015, z);
    m.receiveShadow = true;
    group.add(m);
  };
  addAsphalt(0, 0, 14, 72); // Mid corridor road
  addAsphalt(0, -32, 76, 10); // CT-Spawn cross road
  addAsphalt(-31, 10, 14, 30); // B Tunnel floor
  addAsphalt(31, -22, 16, 22); // A Site cargo apron

  // ---- Perimeter Walls (X: ±40, Z: ±38) ----
  addArchWall(0, -39, 82, 6.8, 2, 'sandstone'); // North (behind CT)
  addArchWall(0, 39, 82, 6.8, 2, 'sandstone'); // South (behind T)
  addArchWall(-41, 0, 2, 6.8, 80, 'sandstone'); // West
  addArchWall(41, 0, 2, 6.8, 80, 'sandstone'); // East

  // ---- Core 3-Lane Asymmetric Building Blocks ----
  // West-South Warehouse (separates B Tunnels from Mid)
  addArchWall(-16, 13, 16, 6.4, 22, 'sandstone'); // X: -24..-8, Z: +2..+24
  // West-North Block (separates B Site from Mid/CT)
  addArchWall(-13, -18, 10, 5.8, 12, 'concrete'); // X: -18..-8, Z: -24..-12
  // B-Tunnel / B-Site inner cheek wall (forms clean B Connector gap Z: -12..-4)
  addArchWall(-21, -1, 6, 5.4, 6, 'concrete'); // X: -24..-18, Z: -4..+2

  // East-South Warehouse (separates Mid from A Long)
  addArchWall(16, 14, 16, 6.4, 20, 'sandstone'); // X: +8..+24, Z: +4..+24
  // East-North Block (separates Mid/CT from A Site)
  addArchWall(13, -17, 10, 5.6, 14, 'sandstone'); // X: +8..+18, Z: -24..-10

  // ---- B Tunnels (West Lane, Covered Industrial Passage) ----
  // Roof slab over X: -40..-24, Z: -2..+20 (ceiling at Y = 4.3m)
  const roofMat = makeMat(tex.wallConcrete, 4, 5, 0.92, 0.05, 0x9b968d);
  addBox(-32, 4.3, 9, 16, 0.8, 22, roofMat, { radar: 'tunnel', tag: 'roof' });
  // Tunnel ceiling beams + warm amber worklights
  const beamMat = makeMat(tex.wallTrim, 2, 1, 0.8, 0.35, 0x74787e);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd089).multiplyScalar(4) });
  [16, 9, 2].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.35, 0.5), beamMat);
    beam.position.set(-32, 4.12, bz);
    group.add(beam);
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.25), lampMat);
    fixture.position.set(-32, 3.92, bz);
    group.add(fixture);
  });
  const tunnelLight1 = new THREE.PointLight(0xffbe6b, 14, 20, 1.5);
  tunnelLight1.position.set(-32, 3.6, 12);
  group.add(tunnelLight1);
  const tunnelLight2 = new THREE.PointLight(0xffbe6b, 14, 20, 1.5);
  tunnelLight2.position.set(-32, 3.6, 3);
  group.add(tunnelLight2);

  // B Tunnel entrance choke pillar & interior crate (head-glitch / angle check)
  addArchWall(-37.5, 19.5, 5, 4.3, 1.4, 'concrete'); // Narrows south entry
  addBox(-26.2, 0, 10, 2.2, 1.15, 2.2, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });
  addBox(-37.2, 0, 4, 2.4, 2.2, 2.4, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });

  // ---- B Connector (Lower Rotation Tunnel: Mid <-> B Site, Z: -12..-4, X: -24..-8) ----
  addBox(-16, 4.2, -8, 16, 0.65, 8, roofMat, { radar: 'tunnel', tag: 'roof' });
  const connLight = new THREE.PointLight(0xffcf88, 10, 16, 1.5);
  connLight.position.set(-16, 3.6, -8);
  group.add(connLight);
  // Small cover crate inside connector
  addBox(-16, 0, -5.2, 2.0, 1.1, 1.4, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });

  // ---- Mid Corridor (Iconic Sniper Lane + Double Doors) ----
  // Mid Double Doors at Z = -2 (gap X: -2.2..+2.2 = 4.4m wide crisp sightline)
  const doorMat = makeMat(tex.doorWood, 1, 1, 0.85);
  addBox(-5.1, 0, -2, 5.8, 4.2, 0.75, doorMat, { radar: 'wall' });
  addBox(5.1, 0, -2, 5.8, 4.2, 0.75, doorMat, { radar: 'wall' });
  // Arch lintel over Mid doors
  addBox(0, 4.2, -2, 16, 1.2, 1.1, makeMat(tex.wallConcrete, 4, 1), { shadow: true });

  // Mid "Xbox" tactical jump crate & head-glitch barrier
  addBox(-3.6, 0, 9.5, 2.4, 1.15, 2.4, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });
  addBox(3.4, 0, 17.5, 3.2, 1.1, 0.9, makeMat(tex.wallConcrete, 1, 1), { radar: 'cover' }); // T-Mid head-glitch
  addBox(4.8, 0, -14.5, 2.2, 2.2, 2.2, makeMat(tex.crateWood, 1, 1), { radar: 'cover' }); // CT-Mid cover

  // CT-Spawn Mid shield wall (prevents instant spawn-to-spawn snipe, allows left/right peek)
  addArchWall(0, -26.5, 7.2, 3.4, 1.2, 'concrete');

  // ---- A Short / Catwalk (Mid <-> A Site, X: +8..+24, Z: -10..+4) ----
  // Terrace below the step-up limit.
  addBox(16, 0, -3, 14, 0.32, 10, makeMat(tex.wallConcrete, 3, 2, 0.9), { radar: 'platform' });
  // Partial tactical cover wall on A Short
  addBox(15.5, 0.32, 1.2, 4.2, 1.12, 0.9, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });
  addBox(20.5, 0.32, -6.8, 2.2, 2.1, 2.2, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });

  // ---- A Long (East Sniper Sightline, X: +24..+40) ----
  // A Long Doors choke at Z = +12 (gap X: +28..+35 = 7m)
  addArchWall(26, 12, 4, 4.8, 1.4, 'concrete');
  addArchWall(37.5, 12, 5, 4.8, 1.4, 'concrete');
  addBox(31.5, 4.8, 12, 17, 1.0, 1.6, makeMat(tex.wallConcrete, 4, 1));
  // Long-side shipping container (angled sightline cover)
  addBox(36.2, 0, 1.5, 3.2, 2.8, 8.2, makeMat(tex.containerTeal, 1, 1, 0.65, 0.25), { radar: 'cover' });
  // Pit/corner head-glitch box at A Long south
  addBox(36.5, 0, 21, 2.6, 1.12, 2.2, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });

  // ---- A BOMBA ALANI (Northeast, X: +18..+40, Z: -36..-10) ----
  // Elevated A Site cargo deck (0.34m walkable)
  addBox(29, 0, -23, 18, 0.34, 18, makeMat(tex.wallConcrete, 4, 4, 0.88, 0.05, 0xd4cec2), {
    radar: 'platform',
  });
  // Signature teal shipping container flanking A Site back
  addBox(35.8, 0.34, -27.5, 3.2, 2.85, 7.8, makeMat(tex.containerTeal, 1, 1, 0.62, 0.28), { radar: 'cover' });
  // Default plant cover (double stack + adjacent head-glitch crate)
  addBox(25.2, 0.34, -22.2, 2.4, 2.3, 2.4, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });
  addBox(27.6, 0.34, -22.2, 2.1, 1.12, 2.1, makeMat(tex.crateWood, 1, 1), { radar: 'cover' }); // Head-glitch!
  // A Site front half-wall looking down A Long
  addBox(30.5, 0.34, -14.8, 4.4, 1.12, 0.9, makeMat(tex.wallConcrete, 1, 1), { radar: 'cover' });
  // CT-to-A pillar cover
  addBox(21.2, 0, -30.5, 2.0, 2.4, 2.0, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });

  // ---- B BOMBA ALANI (Northwest, X: -40..-18, Z: -36..-4) ----
  // Terracotta shipping container on B west wall
  addBox(-36.2, 0, -20.5, 3.2, 2.85, 8.2, makeMat(tex.containerRust, 1, 1, 0.66, 0.24), { radar: 'cover' });
  // Central B Site cylindrical industrial silo/pillar (visual cylinder + tight box collider)
  const siloMat = makeMat(tex.wallTrim, 2, 1, 0.55, 0.42, 0xadb5b8);
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 4.2, 18), siloMat);
  silo.position.set(-26.5, 2.1, -18.5);
  silo.castShadow = true;
  silo.receiveShadow = true;
  group.add(silo);
  const siloBand = new THREE.Mesh(
    new THREE.CylinderGeometry(1.38, 1.38, 0.4, 18),
    makeMat(tex.wallTrim, 2, 1, 0.6, 0.23, 0xffad31)
  );
  siloBand.position.set(-26.5, 1.6, -18.5);
  group.add(siloBand);
  colliders.push({ minX: -27.7, maxX: -25.3, minY: 0, maxY: 4.2, minZ: -19.7, maxZ: -17.3, tag: 'silo' });
  raycastMeshes.push(silo);
  radarBlocks.push({ x: -27.7, z: -19.7, w: 2.4, d: 2.4, kind: 'cover' });

  // B Site head-glitch crates & back-plat stack
  addBox(-30.5, 0, -12.5, 3.4, 1.12, 1.0, makeMat(tex.wallConcrete, 1, 1), { radar: 'cover' });
  addBox(-22.2, 0, -23.5, 2.4, 2.25, 2.4, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });
  addBox(-22.2, 0, -26.0, 2.2, 1.12, 2.2, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });
  addBox(-33.5, 0, -31.5, 3.2, 0.34, 4.2, makeMat(tex.wallConcrete, 1, 1), { radar: 'platform' }); // B Back plat
  addBox(-33.5, 0.34, -29.8, 2.8, 1.1, 0.85, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' }); // B Plat head-glitch

  // ---- T-Spawn & CT-Spawn Cover Props ----
  addBox(-8.5, 0, 31.5, 2.6, 1.12, 1.4, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });
  addBox(9.2, 0, 30.8, 2.4, 1.6, 2.4, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });
  addBox(-11.5, 0, -33.2, 2.4, 1.6, 2.4, makeMat(tex.crateSteel, 1, 1), { radar: 'cover' });
  addBox(11.8, 0, -32.8, 2.4, 1.12, 2.0, makeMat(tex.crateWood, 1, 1), { radar: 'cover' });

  // ---- Bomb Site Floor Markings & Spawn Decals ----
  const bombSites = {
    A: { name: 'A Bomba Alanı', minX: 24.5, maxX: 33.5, minZ: -27.5, maxZ: -18.5 },
    B: { name: 'B Bomba Alanı', minX: -34.0, maxX: -25.0, minZ: -25.5, maxZ: -15.5 },
  };
  addDecal(tex.siteDecalA, 29, 0.36, -23, 8.2, 8.2);
  addDecal(tex.siteDecalB, -29.5, 0.03, -20.5, 8.2, 8.2);
  addDecal(tex.spawnDecalT, 0, 0.03, 33.5, 10, 4.8);
  addDecal(tex.spawnDecalCT, 0, 0.03, -33.5, 10, 4.8);

  radarBlocks.push({
    x: bombSites.A.minX,
    z: bombSites.A.minZ,
    w: bombSites.A.maxX - bombSites.A.minX,
    d: bombSites.A.maxZ - bombSites.A.minZ,
    kind: 'siteA',
  });
  radarBlocks.push({
    x: bombSites.B.minX,
    z: bombSites.B.minZ,
    w: bombSites.B.maxX - bombSites.B.minX,
    d: bombSites.B.maxZ - bombSites.B.minZ,
    kind: 'siteB',
  });
  radarBlocks.push({ x: -10, z: 29, w: 20, d: 8, kind: 'spawnT' });
  radarBlocks.push({ x: -10, z: -37, w: 20, d: 8, kind: 'spawnCT' });

  // ---- Wayfinding Wall Signs (authentic CS2 directional clarity) ----
  addWallSign(tex.wallSignA, 16, 3.6, 24.12, 3.8, 1.9, 0); // T-Spawn -> A Long
  addWallSign(tex.wallSignB, -16, 3.6, 24.12, 3.8, 1.9, 0); // T-Spawn -> B Tunnels
  addWallSign(tex.wallSignMid, 0, 4.85, -1.42, 3.4, 1.4, 0); // Above Mid doors
  addWallSign(tex.wallSignA, 39.85, 3.8, -23, 4.2, 2.1, -Math.PI / 2); // Inside A Site
  addWallSign(tex.wallSignB, -39.85, 3.8, -20.5, 4.2, 2.1, Math.PI / 2); // Inside B Site

  dressFacility(group, tex, surfaces, colliders);
  surfaces.finalize(group);

  // ---- Spawns (5v5, spaced cleanly with zero collider overlap) ----
  const tSpawns = [
    new THREE.Vector3(0, 0, 34.5),
    new THREE.Vector3(-4.2, 0, 33.8),
    new THREE.Vector3(4.2, 0, 33.8),
    new THREE.Vector3(-7.0, 0, 35.5),
    new THREE.Vector3(7.0, 0, 35.5),
  ];
  const ctSpawns = [
    new THREE.Vector3(5.5, 0, -35.45),
    new THREE.Vector3(-4.4, 0, -33.5),
    new THREE.Vector3(2.75, 0, -33.5),
    new THREE.Vector3(-7.4, 0, -35.2),
    new THREE.Vector3(7.4, 0, -35.2),
  ];

  const buyZones = {
    T: { name: 'T Satın Alma', minX: -16, maxX: 16, minZ: 27, maxZ: 38 },
    CT: { name: 'CT Satın Alma', minX: -16, maxX: 16, minZ: -38, maxZ: -27 },
  };

  // ---- Callout Regions ----
  const callouts: ZoneRect[] = [
    { name: 'A Bomba Alanı', minX: 18, maxX: 40, minZ: -38, maxZ: -11 },
    { name: 'B Bomba Alanı', minX: -40, maxX: -18, minZ: -38, maxZ: -5 },
    { name: 'T-Spawn', minX: -18, maxX: 18, minZ: 26, maxZ: 39 },
    { name: 'CT-Spawn', minX: -18, maxX: 18, minZ: -39, maxZ: -26 },
    { name: 'A Uzun (Long)', minX: 24, maxX: 40, minZ: -11, maxZ: 38 },
    { name: 'A Kısa (Catwalk)', minX: 8, maxX: 24, minZ: -11, maxZ: 4 },
    { name: 'B Tünelleri', minX: -40, maxX: -24, minZ: -5, maxZ: 38 },
    { name: 'B Bağlantı (Connector)', minX: -24, maxX: -8, minZ: -12, maxZ: -4 },
    { name: 'Orta Kapılar (Mid)', minX: -8, maxX: 8, minZ: -12, maxZ: 6 },
    { name: 'Üst Orta (Top Mid)', minX: -8, maxX: 8, minZ: 6, maxZ: 26 },
    { name: 'CT Orta', minX: -8, maxX: 8, minZ: -26, maxZ: -12 },
  ];

  scene.add(group);

  return {
    group,
    colliders,
    raycastMeshes,
    tSpawns,
    ctSpawns,
    bombSites,
    buyZones,
    callouts,
    radarBlocks,
    bounds: { minX: -40, maxX: 40, minZ: -38, maxZ: 38 },
  };
}
