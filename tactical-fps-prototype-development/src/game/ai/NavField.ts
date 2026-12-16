import * as THREE from 'three';
import type { BoxCollider, MapBuildResult } from '../types';

export type Point = { x: number; z: number };
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);

const padding = 0.41;

// One walkability field is shared by both teams. It is derived from the same solids
// that the player collides with, including the walkable deck and the overhead tunnel.
export class NavField {
  private readonly width: number;
  private readonly length: number;
  private readonly minX: number;
  private readonly minZ: number;
  private readonly solids: BoxCollider[];
  private readonly platforms: BoxCollider[];
  private readonly valid: Uint8Array;
  private readonly neighbors: number[][];
  private readonly cache = new Map<number, Int16Array>();
  private readonly queue: Int32Array;
  private readonly shelter: Point[] = [];
  private readonly occluders: THREE.Box3[];
  private readonly ray = new THREE.Ray();
  private readonly hit = new THREE.Vector3();

  constructor({ colliders, bounds }: Pick<MapBuildResult, 'colliders' | 'bounds'>) {
    this.minX = bounds.minX;
    this.minZ = bounds.minZ;
    this.width = bounds.maxX - bounds.minX + 1;
    this.length = this.width * (bounds.maxZ - bounds.minZ + 1);
    this.solids = colliders.filter(c => c.maxY > 0.42 && c.minY < 1.8);
    this.platforms = colliders.filter(c => c.maxY <= 0.42);
    this.occluders = colliders.map(c => new THREE.Box3(new THREE.Vector3(c.minX, c.minY, c.minZ), new THREE.Vector3(c.maxX, c.maxY, c.maxZ)));
    this.valid = new Uint8Array(this.length);
    this.queue = new Int32Array(this.length);
    this.neighbors = [];
    for (let i = 0; i < this.length; i++) {
      const p = this.point(i);
      this.valid[i] = +this.free(p.x, p.z);
    }
    for (let i = 0; i < this.length; i++) {
      this.neighbors.push([i - 1, i + 1, i - this.width, i + this.width].filter(n => this.valid[n]));
    }
    for (const box of this.solids) {
      const { minX: x, maxX: X, minZ: z, maxZ: Z } = box;
      const candidates: Point[] = [];
      for (const sx of [x - 0.68, X + 0.68]) for (const sz of [z + 0.24, Z - 0.24]) candidates.push({ x: sx, z: sz });
      for (const sz of [z - 0.68, Z + 0.68]) for (const sx of [x + 0.24, X - 0.24]) candidates.push({ x: sx, z: sz });
      this.shelter.push(...candidates.filter(p => this.free(p.x, p.z)));
    }
  }

  public free(x: number, z: number) {
    if (x <= this.minX || z <= this.minZ || x >= this.minX + this.width - 1 || z >= this.minZ + this.length / this.width - 1) return false;
    return !this.solids.some(c => x + padding > c.minX && x - padding < c.maxX && z + padding > c.minZ && z - padding < c.maxZ);
  }

  public floor(p: Point) {
    return this.platforms.find(c => p.x >= c.minX - 0.25 && p.x <= c.maxX + 0.25 && p.z >= c.minZ - 0.25 && p.z <= c.maxZ + 0.25)?.maxY ?? 0;
  }

  public clear(from: THREE.Vector3, to: THREE.Vector3) {
    this.ray.origin.copy(from);
    this.ray.direction.subVectors(to, from);
    const d2 = this.ray.direction.lengthSq();
    if (!d2) return true;
    this.ray.direction.normalize();
    for (const box of this.occluders) {
      if (this.ray.intersectBox(box, this.hit) && this.hit.distanceToSquared(from) < d2 - 0.001) return false;
    }
    return true;
  }

  public canTraverse(from: Point, to: Point) {
    const steps = Math.max(1, Math.ceil(distance(from, to) * 3));
    for (let i = 1; i <= steps; i++) {
      if (!this.free(from.x + (to.x - from.x) * i / steps, from.z + (to.z - from.z) * i / steps)) return false;
    }
    return true;
  }

  public nearestCover(from: Point, contact: THREE.Vector3, reserved: Point[]) {
    let best = 10;
    let goal: Point | null = null;
    const sample = new THREE.Vector3();
    for (const c of this.shelter) {
      const d = distance(from, c);
      if (d >= best || reserved.some(p => distance(p, c) < 1.4)) continue;
      sample.set(c.x, this.floor(c) + 0.87, c.z);
      if (!this.clear(contact, sample) && this.canTraverse(from, c)) {
        best = d;
        goal = c;
      }
    }
    return goal;
  }

  private point(index: number): Point {
    return { x: index % this.width + this.minX, z: Math.floor(index / this.width) + this.minZ };
  }

  private closest(p: Point) {
    const origin = (Math.round(p.z) - this.minZ) * this.width + Math.round(p.x) - this.minX;
    if (this.valid[origin] && this.canTraverse(p, this.point(origin))) return origin;
    let nearest = -1, best = Infinity;
    for (let r = 1; r <= 15 && nearest < 0; r++) {
      for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
        const index = origin + x + z * this.width;
        if (!this.valid[index]) continue;
        const d = distance(this.point(index), p);
        if (d < best) { best = d; nearest = index; }
      }
    }
    return nearest;
  }

  // Reverse BFS is cached per destination, so a rotating squad shares the search.
  private costs(goal: number) {
    const existing = this.cache.get(goal);
    if (existing) return existing;
    const cost = new Int16Array(this.length).fill(32767);
    let head = 0, tail = 1;
    this.queue[0] = goal;
    cost[goal] = 0;
    while (head < tail) {
      const here = this.queue[head++];
      for (const next of this.neighbors[here]) if (cost[next] === 32767) {
        cost[next] = cost[here] + 1;
        this.queue[tail++] = next;
      }
    }
    if (this.cache.size >= 36) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(goal, cost);
    return cost;
  }

  public waypoint(from: Point, to: Point): Point {
    if (this.canTraverse(from, to)) return to;
    const goal = this.closest(to);
    let index = this.closest(from);
    if (index < 0 || goal < 0) return from;
    const costs = this.costs(goal);
    let answer = this.point(index);
    for (let i = 0; i < 12 && index !== goal; i++) {
      const next = this.neighbors[index].reduce((best, n) => costs[n] < costs[best] ? n : best, index);
      if (next === index || !this.canTraverse(from, this.point(next))) break;
      answer = this.point(next);
      index = next;
    }
    return answer;
  }
}