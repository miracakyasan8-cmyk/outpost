import * as THREE from 'three';
import type { BotStyle, Team } from '../types';
import type { NavField, Point } from './NavField';
import { distance } from './NavField';

export type Site = 'A' | 'B';
export type State =
  | 'group'
  | 'escort'
  | 'defend'
  | 'rotate'
  | 'secure'
  | 'recover'
  | 'plant'
  | 'defuse'
  | 'search'
  | 'cover'
  | 'strafe';

export type TStrategy =
  | 'A_LONG_EXEC'
  | 'A_CATWALK_SPLIT'
  | 'B_TUNNEL_EXEC'
  | 'B_MID_SPLIT'
  | 'MID_ADAPTIVE';

export type CTFormation =
  | 'BALANCED_212'
  | 'STRONG_A_311'
  | 'STRONG_B_113'
  | 'AGGRO_MID';

export const SKILL = {
  easy:   { reaction: 0.72, focus: 0.22, head: 0.04, control: 0.50 },
  medium: { reaction: 0.40, focus: 0.37, head: 0.115, control: 0.76 },
  hard:   { reaction: 0.21, focus: 0.53, head: 0.215, control: 0.94 },
  expert: { reaction: 0.13, focus: 0.62, head: 0.27, control: 0.97 },
};

export const BOT_STYLES: Record<BotStyle, { label: string; aggression: number; anchor: number; cover: number }> = {
  aggressive: { label: 'Saldırgan', aggression: 1.22, anchor: 0.35, cover: 0.5 },
  defensive: { label: 'Savunmacı', aggression: 0.78, anchor: 1.4, cover: 1.35 },
  balanced: { label: 'Dengeli', aggression: 1, anchor: 1, cover: 1 },
  tactical: { label: 'Taktiksel', aggression: 1, anchor: 1, cover: 1.25 },
};

export interface Actor {
  id: string;
  pos: THREE.Vector3;
  eyePos: THREE.Vector3;
  team: Team;
  alive: boolean;
}

export interface Objective {
  planted: boolean;
  site: Site | null;
  pos: THREE.Vector3 | null;
  seconds: number;
}

export interface Task {
  state: State;
  point: Point;
  face?: Point;
}

export const PADS = { A: { x: 30, z: -23 }, B: { x: -29.5, z: -20.5 } } as const;

// Crossfire post-plant & retake anchor angles covering all site entrances
const POSTS: Record<Site, Array<{ pos: Point; face: Point }>> = {
  A: [
    { pos: { x: 23.0, z: -24.5 }, face: { x: 20, z: -33 } },  // Default double-box watching CT
    { pos: { x: 31.2, z: -28.8 }, face: { x: 30, z: -14 } },  // Back container watching A Long
    { pos: { x: 28.0, z: -16.8 }, face: { x: 20, z: -4 } },   // Front half-wall watching Short/Long
    { pos: { x: 33.4, z: -21.2 }, face: { x: 21, z: -3 } },   // East deck crossfire on Catwalk
    { pos: { x: 20.5, z: -31.5 }, face: { x: 5, z: -29 } },   // CT-A flank watch
  ],
  B: [
    { pos: { x: -29.0, z: -27.5 }, face: { x: -31, z: -10 } }, // Back plat watching Tunnels
    { pos: { x: -33.2, z: -20.0 }, face: { x: -21, z: -8 } },  // Container crossfire on Connector
    { pos: { x: -24.2, z: -20.8 }, face: { x: -31, z: -8 } },  // East crates crossfire on Tunnels
    { pos: { x: -32.2, z: -13.8 }, face: { x: -20, z: -32 } }, // Front B wall watching CT-B
    { pos: { x: -20.5, z: -31.0 }, face: { x: -6, z: -28 } },  // CT-B flank watch
  ],
};

// Varied CT defensive formations so CTs do not stand on identical spots every round
const CT_SETUPS: Record<CTFormation, Array<{ pos: Point; face: Point }>> = {
  BALANCED_212: [
    { pos: { x: 30.8, z: -16.8 }, face: { x: 30.5, z: 6 } },   // A Site holding Long
    { pos: { x: 22.0, z: -6.2 }, face: { x: 10, z: -3 } },     // A Short/Catwalk crossfire
    { pos: { x: -2.5, z: -16.5 }, face: { x: 0, z: 6 } },      // Mid doors sniper/watcher
    { pos: { x: -31.2, z: -14.2 }, face: { x: -31, z: 6 } },   // B Site holding Tunnels
    { pos: { x: -21.5, z: -8.5 }, face: { x: -9, z: -8 } },    // B Connector crossfire
  ],
  STRONG_A_311: [
    { pos: { x: 32.5, z: -19.5 }, face: { x: 30.5, z: 6 } },   // A Back crossfire
    { pos: { x: 26.5, z: -14.5 }, face: { x: 21, z: -3 } },    // A Front Short watch
    { pos: { x: 15.5, z: -1.5 }, face: { x: 2, z: 0 } },       // Aggressive Catwalk peek
    { pos: { x: -4.5, z: -22.5 }, face: { x: 0, z: 2 } },      // Deep Mid watcher
    { pos: { x: -29.2, z: -25.5 }, face: { x: -31, z: -6 } },  // B Solo anchor
  ],
  STRONG_B_113: [
    { pos: { x: 28.5, z: -25.5 }, face: { x: 29, z: -6 } },    // A Solo anchor
    { pos: { x: 4.5, z: -16.5 }, face: { x: 0, z: 6 } },       // Mid east crate
    { pos: { x: -13.5, z: -7.5 }, face: { x: 0, z: -2 } },     // Aggressive B Connector
    { pos: { x: -33.2, z: -27.5 }, face: { x: -31, z: -4 } },  // B Plat head-glitch
    { pos: { x: -24.5, z: -19.5 }, face: { x: -31, z: -4 } },  // B East crossfire
  ],
  AGGRO_MID: [
    { pos: { x: 29.8, z: -5.5 }, face: { x: 31, z: 14 } },     // A Long forward peek
    { pos: { x: 12.2, z: -3.2 }, face: { x: 0, z: 4 } },       // Catwalk Mid support
    { pos: { x: 1.5, z: -12.0 }, face: { x: 0, z: 12 } },      // Mid aggressive hold
    { pos: { x: -10.5, z: -8.0 }, face: { x: 0, z: 2 } },     // Mid Connector support
    { pos: { x: -31.5, z: -15.0 }, face: { x: -31, z: 8 } },   // B Site anchor
  ],
};

export function visible(nav: NavField, self: Actor, yaw: number, other: Actor): boolean {
  if (!other.alive || self.team === other.team) return false;
  const dx = other.pos.x - self.pos.x;
  const dz = other.pos.z - self.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > 58 || -Math.sin(yaw) * dx - Math.cos(yaw) * dz < 0.42 * d) return false;
  return nav.clear(self.eyePos, other.eyePos);
}

const T_STRATEGIES: TStrategy[] = [
  'A_LONG_EXEC',
  'A_CATWALK_SPLIT',
  'B_TUNNEL_EXEC',
  'B_MID_SPLIT',
  'MID_ADAPTIVE',
];

const CT_FORMATIONS: CTFormation[] = [
  'BALANCED_212',
  'STRONG_A_311',
  'STRONG_B_113',
  'AGGRO_MID',
];

export class SquadPlan {
  public site: Site = 'A';
  public tStrategy: TStrategy = 'A_LONG_EXEC';
  public ctFormation: CTFormation = 'BALANCED_212';
  public support: Site | null = null;
  public supportTime = 0;
  public loose: THREE.Vector3 | null = null;
  public runner = '';
  public leader: THREE.Vector3 | null = null;

  public pickRoundPlays(prevT?: TStrategy, prevCT?: CTFormation): void {
    const tPool = T_STRATEGIES.filter(s => s !== prevT);
    this.tStrategy = tPool[Math.floor(Math.random() * tPool.length)];
    this.site =
      this.tStrategy === 'B_TUNNEL_EXEC' || this.tStrategy === 'B_MID_SPLIT'
        ? 'B'
        : this.tStrategy === 'A_LONG_EXEC' || this.tStrategy === 'A_CATWALK_SPLIT'
          ? 'A'
          : Math.random() < 0.5
            ? 'A'
            : 'B';

    const ctPool = CT_FORMATIONS.filter(f => f !== prevCT);
    this.ctFormation = ctPool[Math.floor(Math.random() * ctPool.length)];
  }

  public setSite(site: Site): void {
    this.site = site;
    this.tStrategy = site === 'A' ? 'A_LONG_EXEC' : 'B_TUNNEL_EXEC';
  }

  public signal(at: Point): void {
    if (Math.abs(at.x) < 9 && at.z > 10) return;
    this.support = at.x >= 0 ? 'A' : 'B';
    this.supportTime = 8.5;
  }

  private routeWaypoints(strategy: TStrategy, slot: number, hasBomb: boolean): Point[] {
    const spread = (slot - 2) * 0.7;
    const pad = PADS[this.site];
    const post = POSTS[this.site][slot % POSTS[this.site].length].pos;

    const aLong = [
      { x: 30.5 + spread, z: 27 },
      { x: 31 + spread * 0.4, z: 12 },
      { x: 30.2 + spread * 0.4, z: -4 },
      hasBomb ? pad : post,
    ];
    const aCatwalk = [
      { x: spread * 0.6, z: 18 },
      { x: spread * 0.3, z: -3.2 },
      { x: 11.5, z: -3.2 },
      { x: 21.5, z: -3.2 },
      hasBomb ? pad : post,
    ];
    // Alternate left/right entry around the B-site front cover box (x: -32.2..-28.8, z: -12.5)
    const bEntryX = slot % 2 === 0 ? -34.2 : -26.8;
    const bTunnels = [
      { x: -30.5 + spread, z: 27 },
      { x: -31 + spread * 0.4, z: 15 },
      { x: -31 + spread * 0.4, z: 3 },
      { x: bEntryX, z: -12.5 },
      hasBomb ? pad : post,
    ];
    const bConnector = [
      { x: spread * 0.6, z: 16 },
      { x: spread * 0.3, z: -7.5 },
      { x: -10.5, z: -8.2 },
      { x: -22.5, z: -8.2 },
      { x: -26.8, z: -14 },
      hasBomb ? pad : post,
    ];

    switch (strategy) {
      case 'A_LONG_EXEC':
        return !hasBomb && slot >= 3 ? aCatwalk : aLong;
      case 'A_CATWALK_SPLIT':
        return !hasBomb && slot >= 3 ? aLong : aCatwalk;
      case 'B_TUNNEL_EXEC':
        return !hasBomb && slot === 4 ? bConnector : bTunnels;
      case 'B_MID_SPLIT':
        return !hasBomb && slot < 2 ? bTunnels : bConnector;
      case 'MID_ADAPTIVE':
        return this.site === 'A' ? aCatwalk : bConnector;
    }
  }

  public assign(
    id: string,
    team: Team,
    slot: number,
    pos: Point,
    hasBomb: boolean,
    objective: Objective
  ): Task {
    const site = objective.site ?? this.site;
    const pad = PADS[site];
    const postEntry = POSTS[site][slot % POSTS[site].length];

    // Post-plant phase: T holds crossfire posts, CT rotates & sends fastest defuser
    if (objective.planted && objective.pos) {
      if (team === 'T') {
        return { state: 'secure', point: postEntry.pos, face: postEntry.face };
      }
      return this.runner === id
        ? { state: 'rotate', point: objective.pos }
        : { state: 'rotate', point: postEntry.pos, face: objective.pos };
    }

    // CT formation + dynamic rotation on site threat
    if (team === 'CT') {
      const setup = CT_SETUPS[this.ctFormation][slot % 5];
      if (
        this.support &&
        this.supportTime > 0 &&
        ((setup.pos.x > 0) !== (this.support === 'A') || Math.abs(setup.pos.x) < 9)
      ) {
        const rotPost = POSTS[this.support][slot % POSTS[this.support].length];
        return { state: 'rotate', point: rotPost.pos, face: { x: PADS[this.support].x, z: 2 } };
      }
      return { state: 'defend', point: setup.pos, face: setup.face };
    }

    // T-side: recover dropped C4 first
    if (this.loose && id === this.runner) {
      return { state: 'recover', point: this.loose };
    }

    // T-side: escort & trade-spacing around the C4 carrier
    if (!hasBomb && this.leader && Math.abs(pos.z) > 10) {
      const distToCarrier = distance(this.leader, pos);
      if (distToCarrier > 18 && slot < 3) {
        const flankX = slot % 2 === 0 ? -2.4 : 2.4;
        const flankZ = 2.6;
        return {
          state: 'escort',
          point: { x: this.leader.x + flankX, z: this.leader.z + flankZ },
          face: pad,
        };
      }
    }

    // Advance monotonically along the round's assigned multi-lane tactical route
    const route = this.routeWaypoints(this.tStrategy, slot, hasBomb);
    let nextPoint = route[route.length - 1];
    for (let i = 0; i < route.length - 1; i++) {
      const wp = route[i];
      const prev = i > 0 ? route[i - 1] : null;
      const horizontalStep = prev && Math.abs(wp.x - prev.x) > 5 && Math.abs(wp.z - prev.z) < 4;
      const passed = horizontalStep
        ? (wp.x > prev!.x ? pos.x >= wp.x - 1.8 : pos.x <= wp.x + 1.8) || distance(pos, wp) < 2.2
        : pos.z <= wp.z + 1.2 || distance(pos, wp) < 2.6;
      if (!passed) {
        nextPoint = wp;
        break;
      }
    }
    return { state: 'group', point: nextPoint, face: pad };
  }
}
