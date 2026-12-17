import * as THREE from 'three';
import type { BoxCollider } from '../types';
import type { WeaponViewModel } from '../weapons/WeaponViewModel';

// Software WebGL and embedded remote desktops can take seconds per HDR frame.
// Bake the static material response once on those devices; keep the live rigs,
// projected shadows, fog, prop textures, effects and depth separation intact.
function sunMask(boxes: BoxCollider[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.scale(12.8, 12.8);
  ctx.translate(40, 40);
  ctx.filter = 'blur(1.4px)';
  ctx.fillStyle = '#687e9e';
  for (const b of boxes) {
    if (b.maxY < 0.5) continue;
    const s = b.minY * 0.71, e = b.maxY * 0.71;
    ctx.beginPath();
    ctx.moveTo(b.minX+s,b.minZ+s);
    ctx.lineTo(b.maxX+s,b.minZ+s);
    ctx.lineTo(b.maxX+e,b.minZ+e);
    ctx.lineTo(b.maxX+e,b.maxZ+e);
    ctx.lineTo(b.minX+e,b.maxZ+e);
    ctx.lineTo(b.minX+s,b.maxZ+s);
    ctx.fill();
  }
  const mask = new THREE.CanvasTexture(canvas);
  mask.flipY = false;
  return mask;
}

function prelight(source: THREE.MeshStandardMaterial) {
  const image = source.map!.image as HTMLCanvasElement;
  const n = source.normalMap!.image as HTMLCanvasElement;
  const p = source.aoMap!.image as HTMLCanvasElement;
  const { width, height } = image;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const dst = canvas.getContext('2d')!;
  const result = image.getContext('2d')!.getImageData(0,0,width,height);
  const normals = n.getContext('2d')!.getImageData(0,0,width,height).data;
  const packed = p.getContext('2d')!.getImageData(0,0,width,height).data;
  for (let i=0; i<result.data.length; i+=4) {
    const shade = packed[i]/255 + (normals[i+1]-normals[i]) * 0.0016;
    const specular = (255-packed[i+1]) * (1-source.roughness) * 0.44;
    for (let j=0; j<3; j++) result.data[i+j] = result.data[i+j] * shade + specular;
  }
  dst.putImageData(result,0,0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const vertexShader = `
  varying vec3 paint;
  varying vec3 at;
  varying vec2 surface;
  varying float fog;
  uniform vec3 tint;
  uniform vec3 glow;
  uniform float shine;
  uniform vec2 tiling;
  void main() {
    mat4 model=modelMatrix;
    paint=tint;
    #ifdef USE_INSTANCING
      model=modelMatrix*instanceMatrix;
    #endif
    #ifdef USE_INSTANCING_COLOR
      paint*=instanceColor;
    #endif
    #ifdef USE_COLOR
      paint*=color;
    #endif
    vec3 normalW=normalize(mat3(model)*normal);
    vec3 sunDir=vec3(-.495,.708,-.501);
    float sun=max(0.,dot(normalW,sunDir));
    at=(model*vec4(position,1.)).xyz;
    vec3 viewDir=normalize(cameraPosition-at);
    float spec=pow(max(0.,dot(normalW,normalize(sunDir+viewDir))),18.)*shine;
    float rim=pow(1.-max(0.,dot(normalW,viewDir)),3.)*shine*.35;
    paint=paint*(vec3(.48,.53,.66)+vec3(.99,.85,.61)*sun)+vec3(1.,.96,.9)*(spec+rim)+glow;
    surface=uv*tiling;
    float dist=length(cameraPosition-at);
    fog=min(.48,dist*dist*.00006);
    gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
  }
`;
const fragmentShader = `
  varying vec3 paint;
  varying vec3 at;
  varying vec2 surface;
  varying float fog;
  uniform sampler2D layer;
  uniform sampler2D shadows;
  uniform float opacity;
  void main(){
    vec4 c=vec4(paint,opacity);
    #ifdef TEXTURED
      c*=texture2D(layer,surface);
    #endif
    #ifdef GROUND
      c.rgb*=texture2D(shadows,at.xz/80.+.5).rgb;
    #endif
    c.rgb=mix(c.rgb,vec3(.95,.77,.53),fog);
    gl_FragColor=c;
    #include <colorspace_fragment>
  }
`;

export class BakedScene {
  private shadow: THREE.Texture;
  private cache = new Map<THREE.Material, THREE.ShaderMaterial>();
  private lit = new Map<unknown, THREE.Texture>();
  private changed: Array<[THREE.Mesh, THREE.Material]> = [];
  private batches = new Map<THREE.InstancedMesh, THREE.Mesh>();

  constructor(boxes: BoxCollider[]) { this.shadow = sunMask(boxes); }

  // CPU implementations of WebGL pay a large per-instance cost. Flatten static
  // cladding into indexed vertex buffers once, retaining spatial culling by region.
  private flatten(mesh: THREE.InstancedMesh) {
    const { position, normal, uv } = mesh.geometry.attributes;
    const count = mesh.count * position.count;
    const packed = new THREE.BufferGeometry();
    const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const normals = positions.clone(), colors = positions.clone();
    const coords = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    const indices: number[] = [];
    const matrix = new THREE.Matrix4(), color = new THREE.Color(), temp = new THREE.Vector3();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i,matrix);
      mesh.getColorAt(i,color);
      const start = i * position.count;
      for (let j = 0; j < position.count; j++) {
        temp.fromBufferAttribute(position,j).applyMatrix4(matrix);
        positions.setXYZ(start+j, temp.x, temp.y, temp.z);
        temp.fromBufferAttribute(normal,j).transformDirection(matrix);
        normals.setXYZ(start+j, temp.x, temp.y, temp.z);
        coords.setXY(start+j, uv.getX(j), uv.getY(j));
        colors.setXYZ(start+j,color.r,color.g,color.b);
      }
      for (const value of mesh.geometry.index!.array) indices.push(start + value);
    }
    packed.setIndex(indices);
    packed.setAttribute('position',positions).setAttribute('normal',normals).setAttribute('color',colors).setAttribute('uv',coords);
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    material.vertexColors = true;
    const compact = new THREE.Mesh(packed, material);
    this.batches.set(mesh,compact);
    return compact;
  }

  private bake = (mesh: THREE.Object3D) => {
    if (!(mesh instanceof THREE.Mesh) || !mesh.material.isMeshStandardMaterial) return;
    if (mesh.userData.facade && mesh instanceof THREE.InstancedMesh) {
      this.bake(this.batches.get(mesh) ?? this.flatten(mesh));
      return;
    }
    const source = mesh.material as THREE.MeshStandardMaterial;
    let material = this.cache.get(source);
    if (!material) {
      const map = source.map;
      let layer: THREE.Texture | null = map;
      if (map && source.normalMap && source.aoMap) {
        if (!this.lit.has(map.image)) this.lit.set(map.image, prelight(source));
        layer = this.lit.get(map.image)!;
      }
      material = new THREE.ShaderMaterial({
        uniforms: {
          tint: { value: source.color },
          glow: { value: source.emissive.clone().multiplyScalar(source.emissiveIntensity * 0.45) },
          shine: { value: source.metalness * Math.max(0, 1 - source.roughness) * 0.55 },
          layer: { value: layer },
          shadows: { value: this.shadow },
          opacity: { value: source.opacity },
          tiling: { value: map?.repeat ?? new THREE.Vector2(1,1) },
        },
        vertexShader, fragmentShader, vertexColors: source.vertexColors, side: source.side,
        transparent: source.transparent, depthWrite: source.depthWrite,
        defines: { ...(map ? { TEXTURED: 1 } : {}), ...(mesh.geometry.type === 'PlaneGeometry' && mesh.rotation.x < -1 ? { GROUND: 1 } : {}) },
      });
      this.cache.set(source, material);
    }
    this.changed.push([mesh, source]);
    mesh.material = material;
  };

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, hands?: WeaponViewModel) {
    scene.traverseVisible(this.bake);
    for (const [mesh, batch] of this.batches) {
      mesh.visible = false;
      scene.add(batch);
    }
    hands?.scene.traverseVisible(this.bake);
    renderer.clear();
    renderer.render(scene,camera);
    if (hands) {
      renderer.clearDepth();
      renderer.render(hands.scene,hands.camera);
    }
    for (const [mesh, material] of this.changed) mesh.material = material;
    this.changed.length = 0;
    for (const [mesh, batch] of this.batches) {
      mesh.visible = true;
      batch.removeFromParent();
    }
  }

  public dispose() {
    this.cache.forEach(m => m.dispose());
    this.lit.forEach(t => t.dispose());
    this.shadow.dispose();
    this.batches.forEach(batch => {
      batch.geometry.dispose();
      (batch.material as THREE.Material).dispose();
    });
  }
}