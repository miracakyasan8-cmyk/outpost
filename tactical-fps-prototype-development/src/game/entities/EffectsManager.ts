import * as THREE from 'three';

interface Tracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class EffectsManager {
  private readonly scene: THREE.Scene;
  private readonly tracers: Tracer[] = [];
  private readonly particles: Particle[] = [];
  private readonly rings: ShockRing[] = [];
  private readonly decals: THREE.Mesh[] = [];
  private readonly maxDecals = 80;

  private readonly decalGeo = new THREE.CircleGeometry(0.045, 8);
  private readonly decalMat = new THREE.MeshBasicMaterial({
    color: 0x1a1816,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  private readonly sparkGeo = new THREE.BoxGeometry(0.045, 0.045, 0.045);

  // Planted C4 visual
  public readonly c4Group = new THREE.Group();
  private readonly c4Led: THREE.Mesh;
  private readonly c4Light: THREE.PointLight;
  private c4BlinkPhase = 0;

  // Ambient drifting desert dust
  private readonly dustPoints: THREE.Points;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Build C4 prop
    const packMat = new THREE.MeshStandardMaterial({ color: 0x4b4638, roughness: 0.8 });
    const brick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), packMat);
    brick.position.y = 0.06;
    brick.castShadow = true;
    const keypad = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.03, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.6 })
    );
    keypad.position.set(0, 0.13, 0);
    this.c4Led = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2222 })
    );
    this.c4Led.position.set(0.09, 0.14, -0.05);
    this.c4Light = new THREE.PointLight(0xff2a1f, 0, 8, 1.8);
    this.c4Light.position.set(0, 0.35, 0);
    this.c4Group.add(brick, keypad, this.c4Led, this.c4Light);
    this.c4Group.visible = false;
    scene.add(this.c4Group);

    // Subtle floating sunlit desert dust motes
    const count = 260;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 76;
      pos[i * 3 + 1] = 0.4 + Math.random() * 6.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 72;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mote = document.createElement('canvas');
    mote.width = mote.height = 32;
    const ctx = mote.getContext('2d')!;
    const glow = ctx.createRadialGradient(16,16,0,16,16,16);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,32,32);
    const dMat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(mote),
      color: 0xf4e3c3,
      size: 0.065,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    scene.add(this.dustPoints);
  }

  public spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xffe29a): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.075, maxLife: 0.075 });
  }

  public spawnWallImpact(point: THREE.Vector3, normal: THREE.Vector3): void {
    // Bullet hole decal (pooled ring buffer)
    const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
    decal.position.copy(point).addScaledVector(normal, 0.015);
    decal.lookAt(point.clone().add(normal));
    this.scene.add(decal);
    this.decals.push(decal);
    if (this.decals.length > this.maxDecals) {
      const old = this.decals.shift()!;
      this.scene.remove(old);
    }

    // Dust & spark puff
    this.spawnBurst(point, normal, 0xd8c39e, 5, 2.8, 0.28, 7.5);
    this.spawnBurst(point, normal, 0xffd07a, 3, 4.5, 0.14, 9.0);
  }

  public spawnEntityHit(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    headshot: boolean,
    helmet: boolean
  ): void {
    if (headshot && helmet) {
      // Metallic golden helmet-dink spark burst!
      this.spawnBurst(point, normal, 0xffe28a, 10, 5.8, 0.26, 10);
      this.spawnBurst(point, normal, 0xffffff, 5, 6.5, 0.16, 8);
    } else if (headshot) {
      this.spawnBurst(point, normal, 0xc92a2a, 10, 4.2, 0.32, 9);
    } else {
      this.spawnBurst(point, normal, 0x9e2424, 6, 3.0, 0.26, 9);
    }
  }

  /**
   * Tactical elimination impact: directional spark/ember burst + expanding shockwave ring.
   */
  public spawnKillEffect(pos: THREE.Vector3, headshot: boolean): void {
    const origin = pos.clone().add(new THREE.Vector3(0, headshot ? 1.56 : 1.18, 0));
    const up = new THREE.Vector3(0, 1, 0);
    if (headshot) {
      this.spawnBurst(origin, up, 0xffd56b, 14, 6.2, 0.44, 10);
      this.spawnBurst(origin, up, 0xff5a36, 10, 4.6, 0.52, 8);
    } else {
      this.spawnBurst(origin, up, 0xff7b38, 10, 4.4, 0.42, 9);
      this.spawnBurst(origin, up, 0x8f2420, 8, 3.2, 0.48, 9);
    }

    const ringGeo = new THREE.RingGeometry(0.14, 0.24, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: headshot ? 0xffd269 : 0xff6b3d,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(pos.x, pos.y + (headshot ? 1.5 : 1.08), pos.z);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.rings.push({ mesh: ring, life: 0.65, maxLife: 0.65, maxScale: headshot ? 4.4 : 3.2 });
  }

  public spawnExplosion(center: THREE.Vector3): void {
    this.spawnBurst(center, new THREE.Vector3(0, 1, 0), 0xff9d3b, 38, 13, 0.95, 11);
    this.spawnBurst(center, new THREE.Vector3(0, 1, 0), 0x4b433b, 26, 9, 1.3, 4);
  }

  private spawnBurst(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    color: number,
    count: number,
    speed: number,
    life: number,
    gravity: number
  ): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin).addScaledVector(normal, 0.04);
      const vel = normal
        .clone()
        .multiplyScalar(speed * (0.35 + Math.random() * 0.65))
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * speed * 0.9,
            Math.random() * speed * 0.6,
            (Math.random() - 0.5) * speed * 0.9
          )
        );
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life, maxLife: life, gravity });
    }
  }

  public setC4(visible: boolean, pos?: THREE.Vector3): void {
    this.c4Group.visible = visible;
    if (visible && pos) {
      this.c4Group.position.copy(pos);
      this.c4BlinkPhase = 0;
    } else {
      this.c4Light.intensity = 0;
    }
  }

  public pulseC4(): void {
    this.c4BlinkPhase = 1.0;
  }

  public clearDecals(): void {
    while (this.decals.length > 0) {
      const d = this.decals.pop()!;
      this.scene.remove(d);
    }
  }

  public update(dt: number, elapsed: number): void {
    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = (t.life / t.maxLife) * 0.85;
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const s = p.life / p.maxLife;
        p.mesh.scale.setScalar(0.35 + s * 0.85);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = s;
      }
    }

    // Expanding kill shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      } else {
        const p = 1 - r.life / r.maxLife;
        r.mesh.scale.setScalar(1 + p * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      }
    }

    // C4 blink decay
    if (this.c4Group.visible) {
      this.c4BlinkPhase = Math.max(0, this.c4BlinkPhase - dt * 4.5);
      (this.c4Led.material as THREE.MeshBasicMaterial).color.setHex(
        this.c4BlinkPhase > 0.25 ? 0xff3b2f : 0x4a0b0b
      );
      this.c4Light.intensity = this.c4BlinkPhase * 9.5;
    }

    // Gentle desert dust drift
    this.dustPoints.position.x = Math.sin(elapsed * 0.12) * 1.6;
    this.dustPoints.position.z = Math.cos(elapsed * 0.09) * 1.2;
  }
}
