import * as THREE from 'three';
import type { Team } from '../types';
import type { Finish } from '../progression/catalog';
import { SkinGenerator } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';

const load = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};

// R: surface paint, G: fingers in front of the item, B: sculpted body depth.
// Project the studio portraits onto a relief mesh, then animate chest and neck separately.
function makeBust(rig: HTMLImageElement) {
  const grid = new THREE.PlaneGeometry(1024, 1536, 128, 192);
  const canvas = document.createElement('canvas');
  canvas.width = 129;
  canvas.height = 193;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(rig, 0, 0, 129, 193);
  const height = ctx.getImageData(0, 0, 129, 193).data;
  const vertices = grid.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) vertices.setZ(i, height[i * 4 + 2] * 0.74);
  grid.computeVertexNormals();
  return grid;
}

const vertex = `
  varying vec2 vUv;
  uniform float breath;
  uniform float nod;
  void main(){
    vUv = uv;
    vec3 p = position;
    float neck = smoothstep(350.,530.,p.y);
    float chest = smoothstep(-490.,200.,p.y);
    p.x += nod * neck * 7.0 + breath * p.x * chest * (1.0-neck) * 0.006;
    p.y += breath*(7.0*chest + 2.5) + nod*neck*(1.8 + p.x*0.019);
    p.z += 5.0*chest*breath + nod*p.x*neck*0.031;
    gl_Position=projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`;

const fragment = `
  varying vec2 vUv;
  uniform sampler2D artwork;
  uniform sampler2D control;
  uniform sampler2D finish;
  uniform bool painted;
  uniform bool fingers;
  void main(){
    vec4 plate = texture2D(artwork, vUv);
    vec2 mask = texture2D(control, vUv).rg;
    if (fingers) plate.a *= mask.g;
    if (plate.a < .012) discard;
    if(painted){
      vec3 paint = texture2D(finish, vec2(vUv.x*1.5, vUv.y*2.)).rgb;
      float value = dot(plate.rgb,vec3(.3,.59,.11));
      float trim = smoothstep(.005,.042,value);
      plate.rgb=mix(plate.rgb,paint*(.18+value*3.2)+plate.rgb*.21,mask.r*trim*.93);
    }
    gl_FragColor = plate;
    #include <colorspace_fragment>
  }
`;

export class Showroom {
  private renderer: THREE.WebGLRenderer;
  private skins = new SkinGenerator();
  private serial = 0;
  private stop?: () => void;
  private pointer = new THREE.Vector2();
  private element: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.element = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: 'low-power' });
    window.addEventListener('pointermove', this.move);
  }

  private move = (event: PointerEvent) => {
    this.pointer.set(event.clientX / window.innerWidth - 0.5, event.clientY / window.innerHeight - 0.5);
  };

  public async show(team: Team, { weapon, variant }: Finish) {
    const serial = ++this.serial;
    const path = `./art/${team.toLowerCase()}`;
    const integrated = weapon === 'ak47';
    const [portrait, control] = await Promise.all([load(path + (integrated ? '' : '-base') + '.webp'), load(path + '-rig.webp')]);
    if (this.serial !== serial) return;
    this.stop?.();
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-534, 534, 801, -801, 10, 5100);
    const geometry = makeBust(control);
    const artwork = new THREE.Texture(portrait);
    artwork.colorSpace = THREE.SRGBColorSpace;
    artwork.needsUpdate = true;
    const rig = new THREE.Texture(control);
    rig.needsUpdate = true;
    const set = this.skins.getMaterialSet(weapon, variant);
    const uniforms = {
      artwork: { value: artwork }, control: { value: rig }, finish: { value: set.body.map ?? artwork },
      painted: { value: integrated && variant !== 'default' && !!set.body.map }, fingers: { value: false },
      breath: { value: 0 }, nod: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false });
    const body = new THREE.Mesh(geometry, material);
    body.renderOrder = -2;
    scene.add(body);
    const held = new THREE.Group();
    let item: THREE.Group | null = null;
    if (!integrated) {
      item = WeaponViewModel.displayItem(weapon, set, variant);
      const modelScale = { glock18: 1370, deagle: 1350, mp9: 1500, awp: 830 }[weapon];
      item.scale.setScalar(modelScale);
      item.position.set(weapon === 'awp' ? 120 : 85, 85, 0);
      item.traverse(mesh => {
        if (mesh instanceof THREE.Mesh) {
          mesh.material.transparent = true;
          mesh.renderOrder = -1;
        }
      });
      held.add(item);
      held.position.set(team === 'CT' ? -39 : -89, 0, 268);
      held.rotation.set(0.23, 0.08, -0.83);
      scene.add(held);
      const front = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: fragment, uniforms: { ...uniforms, fingers: { value: true } },
        transparent: true, depthTest: false, depthWrite: false,
      }));
      front.renderOrder = 2;
      const rim = new THREE.DirectionalLight(0xffbb78, 2.7);
      rim.position.set(-1, 2, 1);
      const fill = new THREE.DirectionalLight(0x9aceff, 1.3);
      fill.position.set(1, 0, 1);
      scene.add(front, new THREE.HemisphereLight(0xe9f6ff, 0xab7058, 1.15), rim, fill);
    }

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cursor = new THREE.Vector2();
    let dirty = true;
    const resize = () => {
      if (!this.element.clientWidth) return;
      dirty = true;
      const width = Math.ceil(Math.min(1068, this.element.clientWidth * Math.max(window.devicePixelRatio, 1.25)));
      this.renderer.setSize(width, Math.round(width * 1.5), false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(this.element);
    resize();
    let last = -100, frame = 0;
    const render = (time: number) => {
      frame = requestAnimationFrame(render);
      if (time - last < 32 || document.hidden || this.element.clientWidth < 1) return;
      if (reduced && !dirty) return;
      last = time;
      dirty = false;
      const t = reduced ? 0 : time * 0.001;
      if (!reduced) cursor.lerp(this.pointer, 0.055);
      uniforms.breath.value = Math.sin(t * 1.86) * 0.78 + Math.sin(t * 3.72) * 0.18;
      uniforms.nod.value = Math.sin(t * 0.84) * 0.67 + Math.cos(t * 1.47) * 0.31 + cursor.x * 0.44;
      camera.position.set(66 * Math.sin(t * 0.54) + cursor.x * 196, 33 * Math.sin(t * 0.35) - cursor.y * 95, 2550);
      camera.lookAt(0, 0, 30);
      held.position.y = (team === 'CT' ? -115 : -68) + uniforms.breath.value * 5;
      if (item && !reduced) WeaponViewModel.animateAddon(item, t);
      this.renderer.render(scene, camera);
      if (!this.element.dataset.ready) this.element.dataset.ready = 'true';
    };
    render(performance.now());
    this.stop = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      artwork.dispose();
      rig.dispose();
      scene.traverse(mesh => {
        if (mesh instanceof THREE.Mesh) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      });
    };
  }

  public dispose() {
    this.serial++;
    this.stop?.();
    window.removeEventListener('pointermove', this.move);
    this.skins.dispose();
    this.renderer.dispose();
  }
}