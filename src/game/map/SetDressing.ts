import * as THREE from 'three';
import type { BoxCollider } from '../types';
import { layerAtlas, SurfaceLibrary } from '../render/SurfaceLibrary';
import type { MapTextureLibrary } from './MapTextures';

type XYZ = [number, number, number];
type Instance = { transform: THREE.Matrix4; color: THREE.Color };

function stencil(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (text === 'route') {
    for (const i of [0, 1]) {
      ctx.fillStyle = i ? '#a9441e' : '#b63319';
      ctx.font = 'italic 800 228px "Barlow Condensed", sans-serif';
      ctx.fillText(i ? 'B' : 'A', i ? 546 : 216, 188);
      ctx.save();
      if (i) { ctx.translate(768, 0); ctx.scale(-1, 1); }
      ctx.beginPath();
      ctx.moveTo(18, 188); ctx.lineTo(111, 114); ctx.lineTo(111, 162); ctx.lineTo(145, 162);
      ctx.lineTo(130, 214); ctx.lineTo(105, 214); ctx.lineTo(105, 259); ctx.fill();
      ctx.restore();
    }
    ctx.font = 'italic 800 66px "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#263e49';
    ctx.fillText('///', 384, 108);
    ctx.font = 'bold 25px monospace';
    ctx.fillText('OUTPOST', 384, 182);
    ctx.font = 'bold 17px monospace';
    ctx.fillText('SEKTÖR 04', 384, 214);
  } else {
    ctx.fillStyle = '#273f4a';
    ctx.font = 'italic 800 356px "Barlow Condensed", sans-serif';
    ctx.fillText(text, 384, 165);
    ctx.font = 'bold 29px monospace';
    ctx.fillText('OUTPOST    /    LOJİSTİK', 384, 346);
  }
  layerAtlas(ctx, 3, 'source-atop', 0.19);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 0.74;
  for (let i = 0; i < 3800; i++) ctx.fillRect((i * 127.731) % 769, (i * 331.772) % 385, 1 + i % 3, 1 + i % 5);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1 });
}

function contact() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#140e0a';
  ctx.filter = 'blur(7px)';
  ctx.fillRect(14, 14, 100, 100);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0.45, depthWrite: false });
}

// Non-blocking architectural details are batched. Placing the dressing separately
// keeps wall positions, objective bounds, radar and player movement in sync.
export function dressFacility(root: THREE.Group, tex: MapTextureLibrary, surfaces: SurfaceLibrary, boxes: BoxCollider[]) {
  const steel = 0x5a6871, dark = 0x26333d, ochre = 0xffac32, rust = 0xbc532b, ivory = 0xdeccb0;
  const parts: Instance[] = [], lights: Instance[] = [], ground: Instance[] = [];
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0,1,0);
  const box = (center: XYZ, size: XYZ, color = steel, group = parts, spin = 0) => {
    matrix.makeRotationY(spin).scale(new THREE.Vector3(...size)).setPosition(...center);
    group.push({ transform: matrix.clone(), color: new THREE.Color(color) });
  };
  const beam = (a: XYZ, b: XYZ, radius: number, color: number) => {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const mid = start.clone().lerp(end, 0.5);
    const delta = end.sub(start);
    const length = delta.length();
    matrix.compose(mid, new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()), new THREE.Vector3(radius, length, radius));
    parts.push({ transform: matrix.clone(), color: new THREE.Color(color) });
  };
  const cable = (a: XYZ, b: XYZ, slack: number) => {
    let last = a;
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      const next: XYZ = [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t - 4*t*(1-t)*slack, a[2]+(b[2]-a[2])*t];
      beam(last, next, 0.046, 0x171d23);
      last = next;
    }
  };
  const label = (at: XYZ, angle: number, text: string, w: number, h: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), stencil(text));
    mesh.receiveShadow = true;
    mesh.position.set(...at);
    mesh.rotation.y = angle;
    root.add(mesh);
  };

  function frontage(x: number, z: number, yaw: number, width: number, height: number, serial: number) {
    const side = Math.sin(yaw), front = Math.cos(yaw);
    const local = (u: number, y: number, offset: number): XYZ => [x + u*front + offset*side, y, z - u*side + offset*front];
    const slab = (u: number, y: number, offset: number, w: number, h: number, d: number, color: number, glow = false) =>
      box(local(u,y,offset), [w,h,d], color, glow ? lights : parts, yaw);
    const accent = x < 0 ? 0x41747d : 0xb45938;
    slab(0,0.76,0.018,width,0.68,0.038,accent);
    slab(0,1.22,0.02,width,0.094,0.046,accent);
    const bays = Math.max(1,Math.round(width / 4.7));
    const spacing = width / bays;
    for (let i = 0; i < bays; i++) {
      const u = spacing * (i + 0.5) - width/2;
      slab(u - spacing/2 + 0.13,height/2,0.052,0.24,height,0.13,steel);
      slab(u - spacing/2 + 0.13,0.85,0.128,0.26,1.7,0.065,dark);
      for (const y of [0.66,0.97,1.28,1.59]) slab(u - spacing/2 + 0.13,y,0.165,0.251,0.116,0.022,ochre);
      slab(u,height-0.99,0.019,spacing - 0.37,1.21,0.055,dark);
      slab(u,height-1,0.061,spacing - 0.56,0.96,0.05,0x60818a);
      for (let j = -1; j < 2; j++) slab(u + j*(spacing-0.53)/4,height-1,0.096,0.058,1.08,0.055,dark);
      slab(u,height-1.62,0.18,spacing - 0.32,0.1,0.40,steel);
      if (i === 1 && width >= 9) {
        slab(u,1.81,0.065,3.95,3.62,0.116,dark);
        for (let j = 0; j < 16; j++) slab(u,0.117 + j * 0.218,0.145,3.7,0.204,0.067,0x72858a);
        slab(u,3.65,0.13,4.2,0.33,0.37,steel);
        slab(u,3.62,0.33,1.45,0.087,0.048,0xffe3a4,true);
      } else if (i === 0 && serial > 0) {
        label(local(u,2.67,0.044),yaw,`0${serial}`,Math.min(3.7,spacing * 0.94),2.4);
      } else if (i%2 === 0) {
        slab(u,2.73,0.098,1.65,0.9,0.213,steel);
        for (let j = 0; j < 6; j++) slab(u,2.42 + j * 0.125,0.218,1.54,0.067,0.06,dark);
        slab(u+1,1.94,0.1,0.089,3.88,0.14,rust);
      }
    }
    slab(0,height+0.98,0,width,.056,.065,ochre);
    slab(0,height+0.57,0,width,.037,.052,steel);
    for(let i=0; i<=bays*2; i++) slab(i*spacing/2-width/2,height+0.54,0,.055,.93,.055,steel);
  }

  let building = 0;
  for (const c of boxes) {
    const w = c.maxX - c.minX, d = c.maxZ - c.minZ, h = c.maxY - c.minY;
    const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2;
    if (c.maxY < 0.45 || c.minY > 1) continue;
    box([x,c.minY+0.024,z],[w+1.25,0.009,d+1.25],0xffffff,ground);
    if (c.tag === 'building' && w > 5 && w < 30 && d > 4 && d < 30) {
      building++;
      frontage(c.maxX,z,Math.PI/2,d,h,building);
      frontage(c.minX,z,-Math.PI/2,d,h,building);
      frontage(x,c.minZ,Math.PI,w,h,building);
      if(z < 0) frontage(x,c.maxZ,0,w,h,building);
      box([x,h+0.86,z],[4.2,1.47,2.5],ivory);
      box([x,h+1.68,z],[4.33,.19,2.68],dark);
      for (let i = -2; i <= 2; i++) box([x+i*0.77,h+0.9,z+1.28],[.64,1.03,.075],dark);
    } else if (d < 10 && w < 6 && h < 3.4 && !c.tag) {
      for (const sign of [-1, 1]) {
        for (const side of [-1,1]) {
          box([x + w * sign * .494,c.minY + h/2,z+d * side * .494],[.089,h+.016,.089],dark);
          box([x + w * sign * .494,c.minY+h-.079,z+d * side * .494],[.112,.15,.112],ochre);
        }
        box([x,c.minY+h-.04,z+sign*d/2],[w,.112,.076],dark);
        if(d>5) {
          box([x+w*sign/2,c.minY+h-.04,z],[.093,.137,d],dark);
          for(let i=0; i<22; i++) box([x+w*sign/2,c.minY+h/2,c.minZ + d*(i+.5)/22],[.04,h-.19,.062],steel);
        }
      }
    }
  }

  // Spawn wayfinding, lane paint, and the sunken metal grates on the central road.
  label([0,1.99,-27.12],Math.PI,'route',6.7,2.75);
  for (const side of [-1,1]) {
    box([3.44*side,1.72,-27.15],[.24,3.44,.126],dark);
    box([3.44*side,1.72,-27.22],[.121,3.37,.028],ochre);
    box([side*2.17,3.48,-27.19],[1.2,.18,.33],dark);
    box([side*2.17,3.43,-27.37],[.98,.071,.035],0xffecb2,lights);
    box([side*5.42,.023,1],[.1,.008,51.6],ochre);
    box([side*5.68,.023,1],[.04,.008,51.6],ivory);
    for(let i=0; i<12; i++) box([side*(1.8+i*3),.026,-28.5],[2.23,.01,.135],ochre);
    box([side*16,.031,-36.1],[32,.008,.13],ivory);
    box([side*15,.021,27],[30,.008,.16],ochre);
    for(const z of [4.5,23,-24]) {
      box([side*5,.039,z],[.55,.015,2.5],dark);
      for(let i=0; i<18; i++) box([side*5,.049,z - 1.18+i*.137],[.52,.012,.068],steel);
    }
    for(const z of [-31,30]) {
      const start = side*3.35;
      box([start,.045,z],[1.82,.012,.21],ivory);
      for(const sign of [-1,1]) box([start+side*.72,.045,z+sign*.25],[.86,.011,.185],ivory,parts,side*sign*.74);
    }
  }
  for (let i=0; i<15; i++) box([-3.36+i*.48,.52,-27.138],[.30,.17,.035],i%2 ? ochre : dark);

  const lightTower = (x: number,z: number,h: number) => {
    box([x,h/2,z],[.156,h,.156],dark);
    box([x,h,z],[2.6,1.06,.38],dark);
    for (const side of [-1,1]) {
      for (let i=-2;i<=2;i++) box([x+i*.46,h+side*.23,z-Math.sign(z)*.21],[.366,.363,.08],0xffefd3,lights);
      beam([x,h-2.06,z],[x+side,h-.37,z],.09,steel);
    }
  };
  lightTower(-10,18,10.6); lightTower(12,16,11.4);
  lightTower(-11,-18.2,11.2); lightTower(12,-18.2,10);
  for (const z of [16,16.41,-18,-18.38]) cable([-11,9.4,z],[12,9.2,z],z % 1 ? 2.33 : 1.5);
  cable([11,9,-18],[12,10.2,17],2.9);
  cable([-11,9,-18],[-10,9,18],2.28);

  function lattice(x: number, z: number, height: number) {
    for (const sx of [-1,1]) for(const sz of [-1,1]) box([x+sx, height/2, z+sz],[.158,height,.158],steel);
    for(let y=0;y<height-1.95;y+=2) for(const sign of [-1,1]) {
      beam([x-sign,y,z+sign],[x+sign,y+2,z+sign],.124,steel);
      beam([x-sign,y,z+sign],[x-sign,y+2,z-sign],.124,steel);
      box([x,y,z+sign],[2,.123,.123],dark);
    }
    box([x,height,z],[3.5,.39,3.5],dark);
    box([x,height+1,z],[2.91,1.62,2.91],ivory);
    box([x,height+1.31,z],[3.02,.7,3.02],0x234252);
    box([x,height+2,z],[3.8,.26,3.65],steel);
    box([x+.9,height+4,z],[.11,4,.11],dark);
    box([x+.9,height+6,z],[.17,.21,.17],0xff3717,lights);
  }
  lattice(-19,47,16); lattice(29,-49,18); lattice(-48,-10,18); lattice(45,13,16);
  for (const z of [-54,51]) {
    const x = z < 0 ? -9 : 8;
    lattice(x,z,21);
    for (const sign of [-1,1]) {
      box([x,24.7+sign*.8,z],[36,.24,.67],ochre);
      beam([x,29,z],[x+sign*16,25.6,z],.1,dark);
    }
    box([x,27,z],[.45,5,.41],rust);
    for(let i=-17;i<=17;i++) beam([x+i,24.7+(i%2 ? .8 : -.8),z],[x+i+1,24.7+(i%2 ? -.8 : .8),z],.13,ochre);
    box([x-12,20,z],[.064,8,.064],dark);
    box([x-12,16,z],[.62,.93,.3],rust);
  }
  for (const x of [-48,49]) for(const z of [-31,-22,26]) {
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.8,3.8,16,32),surfaces.material(tex.wallTrim,4,3,0.7,0.35,0xd0c1b0));
    silo.position.set(x,8,z);
    root.add(silo);
    for(const y of [9,14,15.9]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(3.87,3.87,.53,32),surfaces.material(tex.wallTrim,4,1,0.58,0.32,rust));
      band.position.set(x,y,z);
      root.add(band);
    }
  }

  const batch = (items: Instance[], mat: THREE.Material, shadow: boolean) => {
    const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,items.length);
    items.forEach((item,i) => { instances.setMatrixAt(i,item.transform); instances.setColorAt(i,item.color); });
    instances.castShadow = instances.receiveShadow = shadow;
    if (shadow) instances.userData.facade = true;
    root.add(instances);
  };
  // Keep batches spatially local; a single level-sized bounding sphere can't be culled.
  const regions = new Map<string, Instance[]>();
  for (const part of parts) {
    const pos = new THREE.Vector3().setFromMatrixPosition(part.transform);
    const key = `${Math.round(pos.x / 13)},${Math.round(pos.z / 13)}`;
    if (!regions.has(key)) regions.set(key, []);
    regions.get(key)!.push(part);
  }
  const facade = surfaces.material(tex.wallTrim,1,1,0.68,0.36);
  regions.forEach(region => batch(region,facade,true));
  batch(lights,new THREE.MeshBasicMaterial({ color: new THREE.Color(5,5,5) }),false);
  batch(ground,contact(),false);
}