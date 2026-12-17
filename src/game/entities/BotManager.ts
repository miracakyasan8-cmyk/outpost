import * as THREE from 'three';
import type { BotStyle, Difficulty, HitZone, MapBuildResult, Team, WeaponId } from '../types';
import { WEAPONS } from '../weapons/weaponData';
import { ROUND } from '../core/constants';
import { NavField, distance, type Point } from '../ai/NavField';
import {
  SKILL,
  BOT_STYLES,
  SquadPlan,
  visible,
  type Actor,
  type CTFormation,
  type Objective,
  type Site,
  type State,
  type TStrategy,
} from '../ai/Behavior';
import { AgentKit, AgentRig } from './AgentRig';

export interface BotEntity extends Actor {
  name: string;
  slotIndex: number;
  model: AgentRig;
  helmetMesh: THREE.Mesh;
  position: THREE.Vector3;
  anchor: Point;
  yaw: number;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  weaponId: WeaponId;
  ammo: number;
  cooldown: number;
  reload: number;
  reaction: number;
  flash: number;
  burst: number;
  spottedTimer: number;
  hasBomb: boolean;
  action: number;
  state: State;
  target: string | null;
  memory: Point | null;
  memoryTime: number;
  cover: Point | null;
  coverTime: number;
  side: number;
  sideTime: number;
  sense: number;
  waypoint: Point | null;
  repath: number;
  steps: number;
}

export interface BotShotEvent {
  shooter: BotEntity;
  targetType: 'player' | 'bot';
  targetBot?: BotEntity;
  origin: THREE.Vector3;
  hitPoint: THREE.Vector3;
  hitZone: HitZone | null;
  weaponId: WeaponId;
}

type Human = Actor & { hasBomb: boolean; yaw: number };
type Callbacks = {
  shot: (event: BotShotEvent) => void;
  plant: (bot: BotEntity, site: Site) => void;
  defuse: (bot: BotEntity) => void;
  step: (strength: number) => void;
};

const NAMES = {
  T: ['Kuzey', 'Bora', 'Demir', 'Sarp', 'Volkan'],
  CT: ['Yaman', 'Kerem', 'Atlas', 'Deniz', 'Arda'],
};
const ZONE_Y = { head: 1, arm: 0.76, chest: 0.8, stomach: 0.58, leg: 0.31 };

export class BotManager {
  public bots: BotEntity[] = [];
  public allHitMeshes: THREE.Mesh[] = [];
  private readonly scene: THREE.Scene;
  private readonly map: MapBuildResult;
  private readonly nav: NavField;
  private readonly assets = new AgentKit();
  public plan = new SquadPlan();
  private prevTStrategy?: TStrategy;
  private prevCTFormation?: CTFormation;
  private skill = SKILL.medium;
  private style: BotStyle = 'tactical';
  private radarTimer = 0;

  constructor(scene: THREE.Scene, map: MapBuildResult) {
    this.scene = scene;
    this.map = map;
    this.nav = new NavField(map);
  }

  public dispose() {
    this.bots.forEach(b => b.model.root.removeFromParent());
    this.assets.dispose();
  }

  public spawnTeams(
    human: Team,
    round: number,
    fullGear: boolean,
    difficulty: Difficulty,
    bombCarrierSlot = 1,
    style: BotStyle = 'tactical'
  ) {
    this.bots.forEach(b => b.model.root.removeFromParent());
    this.bots = [];
    this.allHitMeshes = [];
    this.plan = new SquadPlan();
    this.plan.pickRoundPlays(this.prevTStrategy, this.prevCTFormation);
    this.prevTStrategy = this.plan.tStrategy;
    this.prevCTFormation = this.plan.ctFormation;
    this.skill = SKILL[difficulty];
    this.style = style;
    const armored = fullGear || round > 1;

    for (const team of ['T', 'CT'] as const) {
      const spawns = team === 'T' ? this.map.tSpawns : this.map.ctSpawns;
      spawns.forEach((spawn, i) => {
        if (i === 0 && team === human) return;
        const id = `${team}_${i}`;
        const weaponId = this.chooseItem(team, i, armored);
        const model = new AgentRig(this.assets, id, team, weaponId, armored);
        const position = model.root.position.copy(spawn);
        const yaw = team === 'T' ? 0 : Math.PI;
        model.root.rotation.y = yaw;
        const hasBomb = team === 'T' && i === bombCarrierSlot;
        model.pack.visible = hasBomb;
        this.scene.add(model.root);
        this.allHitMeshes.push(...model.hitMeshes);
        this.bots.push({
          id,
          name: NAMES[team][i],
          team,
          slotIndex: i,
          model,
          helmetMesh: model.helmet,
          position,
          anchor: { x: spawn.x, z: spawn.z },
          pos: position,
          eyePos: position.clone().setY(1.62),
          yaw,
          weaponId,
          ammo: WEAPONS[weaponId].magSize,
          hp: 100,
          armor: armored ? 100 : 0,
          hasHelmet: armored,
          alive: true,
          hasBomb,
          cooldown: 0,
          reload: 0,
          reaction: 0,
          flash: 0,
          burst: 0,
          spottedTimer: 0,
          action: 0,
          state: team === 'T' ? 'group' : 'defend',
          target: null,
          memory: null,
          memoryTime: 0,
          cover: null,
          coverTime: 0,
          side: i % 2 ? 1 : -1,
          sideTime: 0,
          sense: i * 0.018,
          waypoint: null,
          repath: 0,
          steps: Math.random(),
        });
      });
    }
  }

  private chooseItem(team: Team, i: number, armored: boolean): WeaponId {
    if (!armored) return i === 0 ? 'deagle' : 'glock18';
    if (i === 2) return 'awp';
    return i === 4 || (team === 'CT' && i % 2) ? 'mp9' : 'ak47';
  }

  public getBotById(id: string) {
    return this.bots.find(b => b.id === id);
  }

  public getBombCarrier(): BotEntity | undefined {
    return this.bots.find(b => b.alive && b.hasBomb);
  }

  public get dropped() {
    return this.plan.loose;
  }

  public dropDevice(p: THREE.Vector3) {
    this.plan.loose = p.clone().setY(this.nav.floor(p));
  }

  public killBot(b: BotEntity, threatPos?: Point) {
    b.alive = false;
    b.hp = 0;
    if (b.hasBomb) this.dropDevice(b.pos);
    b.hasBomb = b.model.pack.visible = false;
    this.allHitMeshes = this.allHitMeshes.filter(m => m.userData.botId !== b.id);

    // Tactical trade / rotation alert to nearby surviving teammates
    const alertTarget = threatPos ?? b.pos;
    if (b.team === 'CT') this.plan.signal(b.pos);
    for (const ally of this.bots) {
      if (!ally.alive || ally.team !== b.team || ally.target) continue;
      if (distance(ally.pos, b.pos) < 25) {
        ally.memory = { x: alertTarget.x, z: alertTarget.z };
        ally.memoryTime = 3.2;
      }
    }
  }

  // Audio stores only a fleeting place to investigate. It cannot create a visible target.
  public noise(p: Point, team: Team, loud: boolean) {
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === team || bot.target || distance(bot.pos, p) > (loud ? 32 : 12)) continue;
      bot.memory = { x: Math.round(p.x), z: Math.round(p.z) };
      bot.memoryTime = loud ? 2.1 : 1.2;
    }
  }

  private coordinate(dt: number, human: Human, objective: Objective) {
    this.plan.supportTime -= dt;
    const alive = this.bots.filter(bot => bot.alive);
    this.plan.leader =
      human.hasBomb && human.alive ? human.pos : alive.find(b => b.hasBomb)?.pos ?? null;
    if (this.plan.leader && Math.abs(this.plan.leader.x) > 17) {
      this.plan.setSite(this.plan.leader.x > 0 ? 'A' : 'B');
    }
    const goal = objective.planted ? objective.pos : this.plan.loose;
    this.plan.runner = '';
    if (goal) {
      const candidates = alive.filter(b => b.team === (objective.planted ? 'CT' : 'T'));
      const runner =
        candidates.find(b => b.action > 0) ??
        candidates.sort((a, b) => distance(a.pos, goal) - distance(b.pos, goal))[0];
      if (runner) {
        this.plan.runner = runner.id;
        if (!objective.planted && distance(runner.pos, goal) < 1.45) {
          runner.hasBomb = true;
          this.plan.loose = null;
        }
      }
    }
    this.radarTimer -= dt;
    if (human.alive && this.radarTimer <= 0) {
      this.radarTimer = 0.1;
      for (const b of alive) if (visible(this.nav, human, human.yaw, b)) b.spottedTimer = 1.55;
    }
  }

  private scan(b: BotEntity, human: Human) {
    let nearest: Actor | undefined;
    let best = Infinity;
    for (const actor of [human, ...this.bots]) {
      if (!visible(this.nav, b, b.yaw, actor)) continue;
      if (b.team === human.team && 'spottedTimer' in actor) actor.spottedTimer = 1.6;
      if (b.team === 'CT') this.plan.signal(actor.pos);
      const d = distance(b.pos, actor.pos) * (b.target === actor.id ? 0.75 : 1);
      if (d < best) {
        best = d;
        nearest = actor;
      }
    }
    if (nearest && nearest.id !== b.target) {
      b.reaction = this.skill.reaction * (0.9 + Math.random() * 0.45);
      b.burst = 0;
    }
    b.target = nearest?.id ?? null;
    if (nearest) {
      b.memory = { x: nearest.pos.x, z: nearest.pos.z };
      b.memoryTime = 1.8;
      // Alert nearby teammates to set up crossfire / trade
      for (const ally of this.bots) {
        if (ally === b || !ally.alive || ally.team !== b.team || ally.target) continue;
        if (distance(ally.pos, b.pos) < 18) {
          ally.memory = { x: nearest.pos.x, z: nearest.pos.z };
          ally.memoryTime = 2.2;
        }
      }
      if (b.coverTime <= 0) {
        const occupied = this.bots
          .filter(other => other !== b && other.team === b.team && other.alive && other.cover)
          .map(other => other.cover!);
        b.cover = this.style === 'aggressive' && distance(b.pos, nearest.pos) < 15
          ? null
          : this.nav.nearestCover(b.pos, nearest.eyePos, occupied);
        b.coverTime = (1.9 + Math.random() * 1.65) * BOT_STYLES[this.style].cover;
      }
    }
    b.sense = 0.1 + Math.random() * 0.045;
  }

  private aim(b: BotEntity, at: Point, dt: number) {
    const yaw = Math.atan2(b.pos.x - at.x, b.pos.z - at.z);
    const diff = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
    const turnRate = this.style === 'aggressive' ? 9.4 : this.style === 'defensive' ? 7.6 : 8.4;
    b.yaw += diff * (1 - Math.exp(-turnRate * dt));
    return Math.abs(diff);
  }

  private move(b: BotEntity, destination: Point, speed: number, dt: number) {
    if (distance(b.pos, destination) < 0.32) return 0;
    if (!b.waypoint || b.repath <= 0 || distance(b.pos, b.waypoint) < 0.32) {
      b.waypoint = this.nav.waypoint(b.pos, destination);
      b.repath = 0.28;
    }
    const dx = b.waypoint.x - b.pos.x;
    const dz = b.waypoint.z - b.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.03) return 0;
    let x = dx / d;
    let z = dz / d;
    for (const other of this.bots) {
      if (other === b || !other.alive) continue;
      const gap = distance(b.pos, other.pos);
      if (gap >= 0.98 || !gap) continue;
      const repel = ((1 - gap) * 0.95) / gap;
      x += (b.pos.x - other.pos.x) * repel;
      z += (b.pos.z - other.pos.z) * repel;
    }
    const amount = Math.min(speed * dt, d) / Math.max(1, Math.hypot(x, z));
    const px = b.pos.x;
    const pz = b.pos.z;
    if (this.nav.free(px + amount * x, pz)) b.pos.x += amount * x;
    if (this.nav.free(b.pos.x, pz + amount * z)) b.pos.z += amount * z;
    const moved = Math.hypot(b.pos.x - px, b.pos.z - pz);
    if (moved < 0.001) b.repath = 0;
    return moved / Math.max(dt, 0.001);
  }

  private act(b: BotEntity, objective: Objective, dt: number, cb: Callbacks) {
    let site: Site | undefined;
    if (b.hasBomb && !objective.planted) {
      site = (['A', 'B'] as const).find(key => {
        const area = this.map.bombSites[key];
        return (
          b.pos.x > area.minX + 0.4 &&
          b.pos.x < area.maxX - 0.4 &&
          b.pos.z > area.minZ + 0.4 &&
          b.pos.z < area.maxZ - 0.4
        );
      });
    }
    const canUse =
      objective.planted &&
      this.plan.runner === b.id &&
      objective.pos &&
      distance(b.pos, objective.pos) < 2.05 &&
      this.nav.clear(b.eyePos, objective.pos.clone().add(new THREE.Vector3(0, 0.18, 0)));
    if ((!canUse && !site) || (b.target && !(canUse && objective.seconds < 8))) {
      b.action = 0;
      return false;
    }
    b.state = site ? 'plant' : 'defuse';
    b.action += dt;
    if (b.action >= (site ? ROUND.PLANT_TIME : ROUND.DEFUSE_TIME)) {
      b.action = 0;
      if (site) {
        b.hasBomb = false;
        cb.plant(b, site);
      } else cb.defuse(b);
    }
    return true;
  }

  private fire(b: BotEntity, target: Actor, cb: Callbacks) {
    if (b.cooldown > 0 || b.reaction > 0 || b.reload > 0 || !visible(this.nav, b, b.yaw, target)) return;
    const stats = WEAPONS[b.weaponId];
    if (!b.ammo) {
      b.reload = stats.reloadTime;
      return;
    }
    const d = distance(b.pos, target.pos);
    const roll = Math.random();
    let zone: HitZone | null =
      roll < this.skill.head
        ? 'head'
        : roll < 0.56
          ? 'chest'
          : roll < 0.72
            ? 'stomach'
            : roll < 0.85
              ? 'arm'
              : 'leg';
    const point = target.pos.clone();
    point.y += (target.eyePos.y - target.pos.y) * ZONE_Y[zone];
    const stability = Math.pow(this.skill.control, b.burst * 0.34);
    const chance = Math.max(
      0.065,
      (this.skill.focus - d * 0.0038 + b.model.crouch * 0.052) * stability
    );
    if (!this.nav.clear(b.eyePos, point) || Math.random() > chance) {
      zone = null;
      point.copy(target.eyePos);
      point.x += Math.cos(b.yaw) * b.side * 0.72;
      point.z -= Math.sin(b.yaw) * b.side * 0.72;
      point.y += Math.random() * 0.55;
      if (!this.nav.clear(b.eyePos, point)) point.copy(target.eyePos);
    }
    b.ammo--;
    b.flash = 1;
    b.cooldown = (60 / stats.rpm) * 1.44 + 0.04;
    if (++b.burst >= (stats.automatic ? 5 : 2)) {
      b.cooldown += 0.33;
      b.burst = 0;
    }
    this.noise(b.pos, b.team, true);
    cb.shot({
      shooter: b,
      targetType: target.id === 'player' ? 'player' : 'bot',
      targetBot: this.getBotById(target.id),
      origin: b.eyePos.clone(),
      hitPoint: point,
      hitZone: zone,
      weaponId: b.weaponId,
    });
  }

  public update(dt: number, frozen: boolean, human: Human, objective: Objective, cb: Callbacks) {
    if (!frozen) this.coordinate(dt, human, objective);
    for (const b of this.bots) {
      if (frozen || !b.alive) {
        b.model.animate(dt, 0, false, 0, 0, b.alive);
        continue;
      }
      for (const timer of [
        'spottedTimer',
        'repath',
        'coverTime',
        'sideTime',
        'reaction',
        'sense',
        'memoryTime',
        'cooldown',
      ] as const) {
        b[timer] -= dt;
      }
      b.flash = Math.max(0, b.flash - dt * 8);
      if (b.memoryTime <= 0) b.memory = null;
      if (b.coverTime <= 0) b.cover = null;
      if (b.sense <= 0) this.scan(b, human);
      const stats = WEAPONS[b.weaponId];
      if (b.reload > 0) {
        b.reload = Math.max(0, b.reload - dt);
        if (!b.reload) b.ammo = stats.magSize;
      }
      const contact = b.target === 'player' ? human : b.target && this.getBotById(b.target);
      const target = contact && visible(this.nav, b, b.yaw, contact) ? contact : undefined;
      if (!target) b.target = null;
      const urgent = objective.planted && b.id === this.plan.runner && objective.seconds < 10;
      let low = false;
      let speed = 0;

      if (this.act(b, objective, dt, cb)) {
        low = true;
      } else if (target && !urgent) {
        const error = this.aim(b, target.pos, dt);
        if (b.cover && distance(b.pos, b.cover) > 0.5 && b.coverTime > 0.5) {
          if (b.state !== 'cover') b.repath = 0;
          b.state = 'cover';
          speed = this.move(b, b.cover, 4.2, dt);
        } else {
          b.state = 'strafe';
          if (b.sideTime <= 0) {
            b.side *= -1;
            b.sideTime = 0.68 + Math.random() * 0.65;
            b.repath = 0;
          }
          low = b.sideTime < 0.56 || b.reload > 0;
          if (this.style === 'aggressive' && distance(b.pos, target.pos) > 8) {
            speed = this.move(b, target.pos, stats.moveSpeed * 0.94, dt);
          } else if (!low) {
            const side = {
              x: b.pos.x + Math.cos(b.yaw) * b.side,
              z: b.pos.z - Math.sin(b.yaw) * b.side,
            };
            if (this.nav.canTraverse(b.pos, side)) speed = this.move(b, side, 2.4, dt);
          }
        }
        if (error < 0.2 && b.state !== 'cover') this.fire(b, target, cb);
      } else if (!urgent && b.memory && b.cover && b.coverTime > 0.7 && b.memoryTime > 0.95 && b.state === 'cover') {
        this.aim(b, b.memory, dt);
        speed = this.move(b, b.cover, 3.56, dt);
        low = speed < 0.5;
      } else {
        const task = this.plan.assign(b.id, b.team, b.slotIndex, b.pos, b.hasBomb, objective);
        const search = b.memory && !urgent && !b.hasBomb && !objective.planted && this.plan.runner !== b.id;
        const goal = search ? b.memory! : task.point;
        const state = search ? 'search' : task.state;
        if (state !== b.state) b.repath = 0;
        b.state = state;
        const near = distance(goal, b.pos) < (search ? 1.5 : 0.6);
        const turnTo = b.memory && !urgent ? b.memory : near ? task.face : b.waypoint;
        if (!near) {
          const styleConfig = BOT_STYLES[this.style];
          let destination = goal;
          if (this.style === 'defensive') {
            const dx = goal.x - b.anchor.x, dz = goal.z - b.anchor.z;
            const distanceToGoal = Math.hypot(dx, dz);
            const leash = 5.2 * styleConfig.anchor;
            if (distanceToGoal > leash) destination = { x: b.anchor.x + dx / distanceToGoal * leash, z: b.anchor.z + dz / distanceToGoal * leash };
          }
          speed = this.move(b, destination, stats.moveSpeed * (state === 'rotate' ? 0.99 : 0.84) * styleConfig.aggression, dt);
        }
        if (turnTo) this.aim(b, turnTo, dt);
        low = near && (state === 'secure' || state === 'defend');
      }

      if (speed > 2.6 && !low) {
        b.steps += speed * dt;
        if (b.steps > 2.4) {
          b.steps = 0;
          this.noise(b.pos, b.team, false);
          const volume = 1 - distance(human.pos, b.pos) / 15;
          if (volume > 0) cb.step(volume * 0.58);
        }
      }
      b.pos.y = THREE.MathUtils.damp(b.pos.y, this.nav.floor(b.pos), 19, dt);
      b.model.root.rotation.y = b.yaw;
      b.model.pack.visible = b.hasBomb;
      b.model.animate(dt, speed, low, b.reload > 0 ? 1 - b.reload / stats.reloadTime : 0, b.flash, true);
      b.eyePos.copy(b.pos);
      b.eyePos.y += 1.62 - b.model.crouch * 0.4;
    }
  }
}
