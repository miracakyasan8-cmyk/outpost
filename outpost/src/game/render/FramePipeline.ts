import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { WeaponViewModel } from '../weapons/WeaponViewModel';
import type { BoxCollider, GameSettings } from '../types';
import { BakedScene } from './BakedScene';

const vertexShader = `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }
`;

const highlights = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 pixel;
  void main(){
    vec3 glow=vec3(0.);
    for (int i=-1; i<=1; i++) for (int j=-1;j<=1;j++) {
      vec3 c=texture2D(source,vUv+vec2(float(i),float(j))*pixel*2.5).rgb;
      glow+=c*smoothstep(.62,1.54,dot(c,vec3(.3,.57,.13)));
    }
    gl_FragColor=vec4(glow/9.,1.);
  }
`;

// The scene and hand pass share one linear HDR image. Selective edge smoothing,
// diffuse bloom and film grading run together before the single sRGB conversion.
const composite = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform sampler2D glow;
  uniform vec2 pixel;
  uniform bool high;
  float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
  vec3 smoothEdges(){
    vec3 c=texture2D(source,vUv).rgb;
    float nw=luma(texture2D(source,vUv+pixel*vec2(-.6,.6)).rgb);
    float ne=luma(texture2D(source,vUv+pixel*vec2(.6,.6)).rgb);
    float sw=luma(texture2D(source,vUv+pixel*vec2(-.6,-.6)).rgb);
    float se=luma(texture2D(source,vUv+pixel*vec2(.6,-.6)).rgb);
    float lo=min(min(nw,ne),min(sw,se)), hi=max(max(nw,ne),max(sw,se));
    if (hi-lo < max(.025,hi*.13)) return c;
    vec2 tangent=vec2((nw+ne)-(sw+se),(ne+se)-(nw+sw));
    vec2 stepUV=pixel*clamp(tangent/(min(abs(tangent.x),abs(tangent.y))+.07),vec2(-3.),vec2(3.));
    vec3 a=(texture2D(source,vUv-.22*stepUV).rgb+texture2D(source,vUv+.22*stepUV).rgb)*.5;
    if (high){
      vec3 b=a*.5+.25*(texture2D(source,vUv-.53*stepUV).rgb+texture2D(source,vUv+.53*stepUV).rgb);
      if (luma(b)>=lo && luma(b)<=hi) a=b;
    }
    return mix(c,a,.72);
  }
  void main() {
    vec3 c=smoothEdges();
    vec3 bloom=texture2D(glow,vUv).rgb*.4;
    for(int i=0;i<6;i++){
      float a=1.0472*float(i);
      bloom+=.1*texture2D(glow,vUv+pixel*9.*vec2(cos(a),sin(a))).rgb;
    }
    c+=bloom*.17;
    vec3 grade=mix(vec3(.90,.985,1.13),vec3(1.06,1.015,.94),smoothstep(.08,.68,luma(c)));
    c=mix(vec3(luma(c)),c,1.075)*grade;
    c*=1.-.24*dot(vUv-.5,vUv-.5);
    gl_FragColor=vec4(max(c,vec3(0.)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class FramePipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private hands: WeaponViewModel;
  private frame: THREE.WebGLRenderTarget;
  private bloom: THREE.WebGLRenderTarget;
  private post: THREE.ShaderMaterial;
  private light: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private pixel = new THREE.Vector2();
  private quality: GameSettings['quality'];
  private lowPower: boolean;
  private baked?: BakedScene;
  private environment: THREE.Texture | null;
  private scale = 1;
  private shadowTime = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, hands: WeaponViewModel, quality: GameSettings['quality'], boxes: BoxCollider[]) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.hands = hands;
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.lowPower = !!info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    this.quality = quality;
    this.environment = scene.environment;
    hands.scene.environmentIntensity = 1.18;
    const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.frame = new THREE.WebGLRenderTarget(1, 1, { type });
    this.bloom = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const uniforms = { source: { value: this.frame.texture }, pixel: { value: this.pixel } };
    this.light = new THREE.ShaderMaterial({ vertexShader, uniforms, fragmentShader: highlights, depthTest: false, depthWrite: false, toneMapped: false });
    this.post = new THREE.ShaderMaterial({ vertexShader, uniforms: { ...uniforms, glow: { value: this.bloom.texture }, high: { value: true } }, fragmentShader: composite, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.post);
    if (this.lowPower) {
      this.baked = new BakedScene(boxes);
    }
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    this.resize(quality);
  }

  public resize(quality = this.quality) {
    if (this.quality !== quality) this.scale = 1;
    this.quality = quality;
    const high = this.quality !== 'balanced';
    const full = !this.lowPower || quality === 'high';
    this.renderer.shadowMap.enabled = full;
    this.renderer.toneMapping = full ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.hands.scene.environment = this.scene.environment = full ? this.environment : null;
    const budget = this.lowPower ? (high ? 464000 : 232000) : (high ? 2410000 : 1190000);
    const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(budget / (innerWidth * innerHeight))) * this.scale;
    const width = Math.max(1, Math.round(innerWidth * ratio)), height = Math.max(1, Math.round(innerHeight * ratio));
    this.renderer.setSize(width, height, false);
    this.frame.setSize(width, height);
    this.bloom.setSize(Math.ceil(width / 5), Math.ceil(height / 5));
    this.pixel.set(1/width, 1/height);
    this.post.uniforms.high.value = high;
  }

  public adapt(fps: number) {
    const floor = this.lowPower ? 0.88 : 0.75;
    const next = fps < 23 ? Math.max(floor, this.scale - 0.12) : fps >= 54 ? Math.min(1, this.scale + 0.04) : this.scale;
    if (Math.abs(next - this.scale) > 0.01) { this.scale = next; this.resize(); }
  }

  public render(withHands: boolean) {
    const r = this.renderer;
    if (this.baked && this.quality !== 'high') return this.baked.render(r, this.scene, this.camera, withHands ? this.hands : undefined);
    const now = performance.now();
    const interval = this.quality === 'balanced' ? 67 : 30;
    if (now - this.shadowTime >= interval) {
      r.shadowMap.needsUpdate = true;
      this.shadowTime = now;
    }
    r.setRenderTarget(this.frame);
    r.clear();
    r.render(this.scene, this.camera);
    if (withHands) {
      r.clearDepth();
      r.render(this.hands.scene, this.hands.camera);
    }
    this.quad.material = this.light;
    r.setRenderTarget(this.bloom);
    this.quad.render(r);
    this.quad.material = this.post;
    r.setRenderTarget(null);
    this.quad.render(r);
  }

  public dispose() {
    this.environment?.dispose();
    this.baked?.dispose();
    this.bloom.dispose();
    this.frame.dispose();
    this.light.dispose();
    this.post.dispose();
    this.quad.dispose();
  }
}