import * as THREE from 'three';
import {
  type EquippedWeaponId, type GamePhase, type GameSettings, type HitFeedback, type HitZone,
  type HudSnapshot, type KillFeedEntry, type KillNotice, type MapBuildResult, type RadarBlip,
  type RoundState, type SkinVariant, type Team, type WeaponId, type WeaponInstance,
  type WeaponSlot, type WeaponStats, type ZoneRect,
} from '../types';
import { ARMOR_PRICES, CAMERA, PHYSICS, ROUND } from './constants';
import { InputManager } from './InputManager';
import { AudioEngine } from './AudioEngine';
import { PlayerController } from '../physics/PlayerController';
import { calculateDamage } from '../physics/DamageModel';
import { WEAPONS } from '../weapons/weaponData';
import { KILL_FEED_MAX, KILL_FEED_TTL, getWeaponCategory } from '../weapons/killFeedTheme';
import { RecoilSystem } from '../weapons/RecoilSystem';
import { SkinGenerator } from '../weapons/SkinGenerator';
import { WeaponViewModel } from '../weapons/WeaponViewModel';
import { buildDeOutpost } from '../map/DeOutpostBuilder';
import { BotManager, type BotEntity, type BotShotEvent } from '../entities/BotManager';
import { EffectsManager } from '../entities/EffectsManager';
import type { PlayerStore, Receipt } from '../progression/PlayerStore';
import { FramePipeline } from '../render/FramePipeline';

const KNIFE: Omit<WeaponStats, 'id' | 'slot'> & { id: 'knife'; slot: 'melee' } = {
  ...WEAPONS.glock18, id: 'knife', slot: 'melee', name: 'Bıçak', damage: 55,
  armorPenetration: 0.85, rpm: 100, automatic: false, moveSpeed: 6.35,
  drawTime: 0.35, reloadTime: 0, recoilScale: 0.6, rangeModifier: 1,
};
type ActiveStats = WeaponStats | typeof KNIFE;

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline: FramePipeline;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  public readonly input: InputManager;
  public readonly audio: AudioEngine;
  public readonly skinGen: SkinGenerator;
  private readonly viewModel: WeaponViewModel;
  private readonly player: PlayerController;
  private readonly recoil: RecoilSystem;
  public readonly map: MapBuildResult;
  private readonly bots: BotManager;
  private readonly effects: EffectsManager;
  private readonly raycaster = new THREE.Raycaster();

  private readonly onSnapshot: (snap: HudSnapshot) => void;
  private readonly profile: PlayerStore;
  private readonly onComplete: (receipt: Receipt) => void;

  private phase: GamePhase = 'title';
  private roundState: RoundState = 'freezetime';
  private roundNumber = 1;
  private roundTimer: number = ROUND.FREEZE_TIME;
  private roundElapsed = 0;
  private bombTimer = 0;
  private bombBeepAccum = 0;
  private bombPlantedSite: 'A' | 'B' | null = null;
  private bombPos: THREE.Vector3 | null = null;
  private scoreT = 0;
  private scoreCT = 0;
  private playerTeam: Team = 'CT';

  private hp = 100;
  private armor = 0;
  private hasHelmet = false;
  private money: number = ROUND.START_MONEY_COMP;
  private alive = true;
  private watching: BotEntity | null = null;
  private hasBomb = false;
  private kills = 0;
  private deaths = 0;
  private headshots = 0;

  private primary: WeaponInstance | null = null;
  private secondary: WeaponInstance | null = null;
  private activeSlot: WeaponSlot = 'secondary';
  private equippedSkins: Record<WeaponId, SkinVariant>;

  private fireCooldown = 0;
  private drawCooldown = 0;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private scopeLevel: 0 | 1 | 2 = 0;
  private actionProgress = 0;
  private hitFeedback: HitFeedback | null = null;
  private hitFeedbackTimer = 0;
  private nextHitId = 1;
  private killNotice: KillNotice | null = null;
  private killNoticeTimer = 0;
  private nextKillNoticeId = 1;
  private killFeed: KillFeedEntry[] = [];
  private nextKillFeedId = 1;
  private damageFlash = 0;
  private damageAngle = 0;

  // Settings
  public settings: GameSettings;

  // Loop bookkeeping
  private rafId = 0;
  private lastTime = 0;
  private accumulator = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private fps = 60;
  private disposed = false;
  private hadPointerLock = false;
  private suppressUnlockPause = false;

  // Reused vectors
  private readonly tmpEye = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snap: HudSnapshot) => void, profile: PlayerStore, audio: AudioEngine, onComplete: (receipt: Receipt) => void) {
    this.onSnapshot = onSnapshot;
    this.profile = profile;
    this.settings = profile.snapshot().settings;
    this.equippedSkins = { ...profile.snapshot().equipped };
    this.onComplete = onComplete;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      CAMERA.BASE_FOV,
      window.innerWidth / window.innerHeight,
      CAMERA.NEAR,
      CAMERA.FAR
    );
    this.camera.rotation.order = 'YXZ';

    this.audio = audio;
    this.skinGen = new SkinGenerator();
    this.viewModel = new WeaponViewModel(
      window.innerWidth / window.innerHeight,
      CAMERA.VIEWMODEL_FOV,
      this.skinGen
    );
    this.player = new PlayerController();
    this.recoil = new RecoilSystem();

    // Build de_outpost
    this.map = buildDeOutpost(this.scene);
    this.bots = new BotManager(this.scene, this.map);
    this.effects = new EffectsManager(this.scene);
    this.pipeline = new FramePipeline(this.renderer, this.scene, this.camera, this.viewModel, this.settings.quality, this.map.colliders);

    this.input = new InputManager(canvas, (locked) => {
      if (locked) {
        this.hadPointerLock = true;
      } else if (this.hadPointerLock && this.phase === 'playing' && !this.suppressUnlockPause) {
        // Browsers can consume Escape without dispatching a key event.
        this.scopeLevel = 0;
        this.phase = 'paused';
        this.input.setActive(false);
      }
      this.suppressUnlockPause = false;
      this.emitSnapshot();
    });

    this.input.setBindings(this.settings.bindings);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  // ---- Public API for React Shell ----

  public startMatch(): void {
    const { match: { team }, settings, equipped } = this.profile.snapshot();
    this.settings = settings;
    this.equippedSkins = { ...equipped };
    this.fpsFrames = this.fpsAccum = this.hudEmitAccum = this.elapsed = 0;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.hadPointerLock = false;
    this.suppressUnlockPause = false;
    this.audio.unlock();
    this.playerTeam = team;
    this.viewModel.setTeam(team);
    this.scoreT = 0;
    this.scoreCT = 0;
    this.roundNumber = 1;
    this.kills = 0;
    this.deaths = 0;
    this.headshots = 0;

    this.money = ROUND.START_MONEY_COMP;
    this.input.setBindings(settings.bindings);

    this.resetPlayerLoadoutForMatchStart();
    this.startRound(true);

    this.phase = 'playing';
    this.input.setActive(true);
    this.input.requestPointerLock();
    this.emitSnapshot();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  public resume(): void {
    if (this.phase === 'paused' || this.phase === 'buy') {
      this.phase = 'playing';
      this.input.setActive(true);
      this.input.requestPointerLock();
      this.emitSnapshot();
    }
  }

  public openBuyMenu(): void {
    if (this.phase !== 'playing' || !this.alive) return;
    if (!this.canPlayerBuy()) {
      return;
    }
    this.scopeLevel = 0;
    this.phase = 'buy';
    this.suppressUnlockPause = true;
    this.input.setActive(false);
    this.input.exitPointerLock();
    this.emitSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'buy') {
      this.scopeLevel = 0;
      this.phase = 'paused';
      this.suppressUnlockPause = true;
      this.input.setActive(false);
      this.input.exitPointerLock();
      this.emitSnapshot();
    } else if (this.phase === 'paused') {
      this.resume();
    }
  }

  public returnToTitle(): void {
    cancelAnimationFrame(this.rafId);
    this.phase = 'title';
    this.scopeLevel = 0;
    this.suppressUnlockPause = true;
    this.input.setActive(false);
    this.input.exitPointerLock();
    this.emitSnapshot();
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    if (patch.quality && patch.quality !== this.settings.quality) this.pipeline.resize(patch.quality);
    this.settings = { ...this.settings, ...patch };
    if (patch.bindings) this.input.setBindings(this.settings.bindings);
    this.audio.setVolume(this.settings.volume);
    this.audio.setMuted(this.settings.muted);
    if (this.phase !== 'title') this.emitSnapshot();
  }

  public buyWeapon(id: WeaponId): boolean {
    if (!this.canPlayerBuy() || !this.alive) return false;
    const stats = WEAPONS[id];
    const alreadyOwned =
      (stats.slot === 'primary' && this.primary?.id === id) ||
      (stats.slot === 'secondary' && this.secondary?.id === id);
    if (alreadyOwned) {
      this.equipSlot(stats.slot);
      this.emitSnapshot();
      return true;
    }
    if (this.money < stats.price) return false;

    this.money -= stats.price;
    const inst: WeaponInstance = { id, ammo: stats.magSize, reserve: stats.reserveMax };
    if (stats.slot === 'primary') {
      this.primary = inst;
    } else {
      this.secondary = inst;
    }
    this.equipSlot(stats.slot, true);
    this.audio.playBuy();
    this.emitSnapshot();
    return true;
  }

  public buyArmor(withHelmet: boolean): boolean {
    if (!this.canPlayerBuy() || !this.alive) return false;
    if (withHelmet) {
      if (this.armor === 100 && this.hasHelmet) return false;
      const cost = this.armor === 100 ? ARMOR_PRICES.helmetUpgrade : ARMOR_PRICES.kevlarHelmet;
      if (this.money < cost) return false;
      this.money -= cost;
      this.armor = 100;
      this.hasHelmet = true;
    } else {
      if (this.armor === 100) return false;
      if (this.money < ARMOR_PRICES.kevlar) return false;
      this.money -= ARMOR_PRICES.kevlar;
      this.armor = 100;
    }
    this.audio.playBuy();
    this.emitSnapshot();
    return true;
  }

  public restartRound(): void {
    if (this.roundState === 'match_over') return;
    if (this.roundState === 'round_over') this.roundNumber++;
    this.startRound(false);
    this.phase = 'playing';
    this.input.setActive(true);
    this.input.requestPointerLock();
    this.emitSnapshot();
  }

  // ---- Round Lifecycle ----

  private resetPlayerLoadoutForMatchStart(): void {
    this.secondary = { id: 'glock18', ammo: WEAPONS.glock18.magSize, reserve: WEAPONS.glock18.reserveMax };
    this.primary = null;
    this.armor = 0;
    this.hasHelmet = false;
    this.activeSlot = 'secondary';
  }

  private startRound(isFirstRound: boolean): void {
    const survived = this.alive && !isFirstRound;
    this.alive = true;
    this.watching = null;
    this.hp = 100;
    this.scopeLevel = 0;
    this.reloadTimer = 0;
    this.accumulator = 0;
    this.fireCooldown = 0;
    this.actionProgress = 0;
    this.bombPlantedSite = null;
    this.bombPos = null;
    this.bombTimer = 0;
    this.bombBeepAccum = 0;
    this.damageFlash = 0;
    this.hitFeedback = null;
    this.killNotice = null;
    this.killNoticeTimer = 0;
    this.killFeed = [];
    this.camera.fov = CAMERA.BASE_FOV;
    this.camera.updateProjectionMatrix();
    this.effects.setC4(false);
    this.effects.clearDecals();
    this.recoil.reset();

    if (!survived && !isFirstRound) {
      this.secondary = { id: 'glock18', ammo: WEAPONS.glock18.magSize, reserve: WEAPONS.glock18.reserveMax };
      this.primary = null;
      this.armor = 0;
      this.hasHelmet = false;
    } else {
      if (this.primary) {
        const stats = WEAPONS[this.primary.id];
        this.primary.ammo = stats.magSize;
        this.primary.reserve = stats.reserveMax;
      }
      if (this.secondary) {
        const stats = WEAPONS[this.secondary.id];
        this.secondary.ammo = stats.magSize;
        this.secondary.reserve = stats.reserveMax;
      }
    }

    // Guarantee one random T member receives the C4 at the start of every round
    const bombCarrierSlot = Math.floor(Math.random() * 5);
    this.hasBomb = this.playerTeam === 'T' && bombCarrierSlot === 0;
    const spawn = this.playerTeam === 'T' ? this.map.tSpawns[0] : this.map.ctSpawns[0];
    const yaw = this.playerTeam === 'T' ? 0 : Math.PI;
    this.player.spawn(spawn, yaw);

    this.bots.spawnTeams(
      this.playerTeam,
      this.roundNumber,
      false,
      this.profile.snapshot().match.difficulty,
      bombCarrierSlot,
      this.profile.snapshot().match.botStyle
    );

    this.equipSlot(this.primary ? 'primary' : 'secondary', true);

    this.roundState = 'freezetime';
    this.roundTimer = ROUND.FREEZE_TIME;
    this.roundElapsed = 0;
  }

  private endRound(winner: Team, _reason: string): void {
    if (this.roundState === 'round_over' || this.roundState === 'match_over') return;
    if (winner === 'T') this.scoreT++;
    else this.scoreCT++;

    const playerWon = winner === this.playerTeam;
    this.money = Math.min(ROUND.MAX_MONEY, this.money + (playerWon ? ROUND.WIN_REWARD : ROUND.LOSS_REWARD));
    this.audio.playRoundEnd(playerWon);
    const matchOver = Math.max(this.scoreT, this.scoreCT) >= ROUND.MAX_ROUNDS_TO_WIN;
    this.roundState = matchOver ? 'match_over' : 'round_over';
    this.roundTimer = ROUND.ROUND_END_DELAY;
    if (matchOver) {
      this.phase = 'results';
      this.input.setActive(false);
      this.input.exitPointerLock();
      this.onComplete(this.profile.reward({
        ...this.profile.snapshot().match, won: playerWon, scoreT: this.scoreT, scoreCT: this.scoreCT,
        kills: this.kills, deaths: this.deaths, headshots: this.headshots,
      }));
    }
    this.emitSnapshot();
  }

  // ---- Main Simulation Loop ----

  private loop = (now: number): void => {
    if (this.disposed || this.phase === 'title' || this.phase === 'results') return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(PHYSICS.MAX_FRAME_DT, Math.max(0.0001, rawDt));

    // FPS meter
    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.9) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      if (this.phase === 'playing' && this.elapsed > 1) this.pipeline.adapt(this.fps);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    // Handle global UI hotkeys even when playing
    if (this.phase === 'playing') {
      if (this.input.consumePress('Escape')) {
        this.togglePause();
      } else if (this.input.consumeAction('buy')) {
        this.openBuyMenu();
      }
    }

    if (this.phase === 'paused' || this.phase === 'buy') return;

    // Bound catch-up work, but don't let slow displays slow the round clock to a crawl.
    const duration = Math.max(dt, Math.min(0.32, rawDt));
    if (this.killFeed.length > 0) {
      const next: KillFeedEntry[] = [];
      for (const entry of this.killFeed) {
        const age = entry.age + duration;
        if (age < entry.ttl) next.push({ ...entry, age });
      }
      this.killFeed = next;
    }
    const slices = Math.ceil(duration / PHYSICS.MAX_FRAME_DT);
    for (let i = 0; i < slices; i++) {
      const step = duration / slices;
      this.elapsed += step;
      this.updateRoundTimers(step);
      if (this.matchFinished()) break;
      this.updatePlayer(step);
      this.updateBots(step);
      this.effects.update(step, this.elapsed);
      if (this.matchFinished()) break;
    }

    // Decay transient HUD timers
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - duration * 2.4);
    if (this.hitFeedbackTimer > 0) {
      this.hitFeedbackTimer -= duration;
      if (this.hitFeedbackTimer <= 0) this.hitFeedback = null;
    }
    if (this.killNoticeTimer > 0) {
      this.killNoticeTimer -= duration;
      if (this.killNoticeTimer <= 0) this.killNotice = null;
    }
    this.input.endFrame();
    this.render(this.alive && this.scopeLevel === 0);

    this.hudEmitAccum += duration;
    if (this.hudEmitAccum >= 1 / 30) {
      this.hudEmitAccum = 0;
      this.emitSnapshot();
    }
  };

  private matchFinished() { return this.roundState === 'match_over'; }

  private updateRoundTimers(dt: number): void {
    if (this.roundState === 'freezetime') {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.roundState = 'live';
        this.roundTimer = ROUND.ROUND_TIME;
        this.roundElapsed = 0;
      }
      return;
    }

    if (this.roundState === 'live') {
      this.roundElapsed += dt;
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.endRound('CT', 'Süre doldu, bomba alanları korundu.');
      }
      this.checkElimination();
      return;
    }

    if (this.roundState === 'bomb_planted') {
      this.roundElapsed += dt;
      this.bombTimer -= dt;
      const interval = this.bombTimer < 5 ? 0.2 : this.bombTimer < 10 ? 0.36 : this.bombTimer < 20 ? 0.6 : 0.95;
      this.bombBeepAccum += dt;
      if (this.bombBeepAccum >= interval) {
        this.bombBeepAccum = 0;
        this.effects.pulseC4();
        this.audio.playBombBeep(this.bombTimer < 10);
      }
      if (this.bombTimer <= 0) {
        if (this.bombPos) this.effects.spawnExplosion(this.bombPos);
        this.audio.playExplosion();
        this.effects.setC4(false);
        this.endRound('T', 'Süre doldu, hedef imha edildi.');
      }
      this.checkElimination();
      return;
    }

    if (this.roundState === 'round_over') {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.roundNumber++;
        this.startRound(false);
      }
    }
  }

  private checkElimination(): void {
    const aliveT = this.countAlive('T');
    const aliveCT = this.countAlive('CT');
    if (aliveCT === 0) {
      this.endRound('T', 'Tüm Anti-Terörist ekibi etkisiz hale getirildi.');
    } else if (aliveT === 0 && this.roundState !== 'bomb_planted') {
      this.endRound('CT', 'Tüm Terörist ekibi etkisiz hale getirildi.');
    }
  }

  private followAlly(dt: number) {
    const live = this.bots.bots.filter(b => b.alive && b.team === this.playerTeam);
    const cycle = this.input.consumeAction('jump') || this.input.consumeAction('fire');
    const currentIndex = this.watching ? live.indexOf(this.watching) : -1;
    if (currentIndex < 0 || cycle) this.watching = live.length ? live[(currentIndex + 1) % live.length] : null;
    const ally = this.watching;
    if (ally) {
      this.tmpDir.set(Math.sin(ally.yaw), 0.38, Math.cos(ally.yaw)).normalize();
      this.raycaster.set(ally.eyePos, this.tmpDir);
      this.raycaster.far = 3.2;
      const wall = this.raycaster.intersectObjects(this.map.raycastMeshes, false)[0];
      this.camera.position.copy(ally.eyePos).addScaledVector(this.tmpDir, wall ? Math.max(0, wall.distance - 0.16) : 3.2);
      this.camera.rotation.set(-0.16, ally.yaw, 0, 'YXZ');
    } else {
      const target = this.bombPos ?? this.player.position;
      this.camera.position.lerp(this.tmpEye.copy(target).add(new THREE.Vector3(5, 7, 4)), 1 - Math.exp(-2 * dt));
      this.camera.lookAt(target);
    }
    if (this.camera.fov !== CAMERA.BASE_FOV) {
      this.camera.fov = CAMERA.BASE_FOV;
      this.camera.updateProjectionMatrix();
    }
  }

  private updatePlayer(dt: number): void {
    if (!this.alive) { this.followAlly(dt); return; }
    const activeInst = this.getActiveWeapon();
    const stats: ActiveStats = this.activeSlot === 'melee' ? KNIFE : WEAPONS[activeInst!.id];
    const canControl = this.phase === 'playing';
    if (canControl) {
      const { dx, dy } = this.input.consumeLookDelta();
      const zoomScale = this.scopeLevel === 2 ? 0.28 : this.scopeLevel === 1 ? 0.52 : 1;
      const sensitivity = this.settings.sensitivity * 0.0022 * zoomScale;
      const arrowX = Number(this.input.isDown('ArrowRight')) - Number(this.input.isDown('ArrowLeft'));
      const arrowY = Number(this.input.isDown('ArrowDown')) - Number(this.input.isDown('ArrowUp'));
      this.player.addLookDelta(dx * sensitivity + arrowX * 1.8 * dt, dy * sensitivity + arrowY * 1.3 * dt);
      this.viewModel.addLookSway(dx, dy);
    }
    const frozen = this.roundState === 'freezetime' || !canControl || this.actionProgress > 0;
    const speed = this.scopeLevel > 0 && stats.scopedMoveSpeed ? stats.scopedMoveSpeed : stats.moveSpeed;
    const axis = this.input.movement();
    const moveInput = {
      forward: canControl ? axis.forward : 0,
      right: canControl ? axis.right : 0,
      jump: canControl && this.input.isActionDown('jump'),
      crouch: canControl && this.input.isActionDown('crouch'),
      walk: canControl && this.input.isActionDown('walk'),
    };
    this.accumulator += dt;
    while (this.accumulator >= PHYSICS.FIXED_DT) {
      const event = this.player.step(PHYSICS.FIXED_DT, moveInput, speed, this.map.colliders, frozen);
      if (event.footstep) {
        this.audio.playFootstep(1);
        this.bots.noise(this.player.position, this.playerTeam, false);
      }
      if (event.landed) this.audio.playLand(event.landSpeed);
      this.accumulator -= PHYSICS.FIXED_DT;
    }
    if (canControl) {
      if (this.input.consumeAction('primary') && this.primary) this.equipSlot('primary');
      if (this.input.consumeAction('secondary') && this.secondary) this.equipSlot('secondary');
      if (this.input.consumeAction('melee')) this.equipSlot('melee');
      if (this.input.consumeWheel() && this.primary && this.secondary && this.activeSlot !== 'melee') {
        this.equipSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
      }
      if (this.input.consumeAction('inspect')) this.viewModel.triggerInspect();
    }
    const current = this.getActiveWeapon();
    const currentStats: ActiveStats = this.activeSlot === 'melee' ? KNIFE : WEAPONS[current!.id];
    if (canControl && current && this.input.consumeAction('reload') && this.reloadTimer <= 0 && this.drawCooldown <= 0 &&
        current.ammo < currentStats.magSize && current.reserve > 0) this.startReload(currentStats.reloadTime);
    if (this.reloadTimer > 0 && current) {
      this.reloadTimer -= dt;
      this.viewModel.setReloadProgress(1 - Math.max(0, this.reloadTimer) / this.reloadDuration);
      if (this.reloadTimer <= 0) {
        const take = Math.min(currentStats.magSize - current.ammo, current.reserve);
        current.ammo += take;
        current.reserve -= take;
        this.viewModel.setReloadProgress(-1);
      }
    }
    if (canControl && this.input.consumeAction('scope') && currentStats.zoomLevels && this.reloadTimer <= 0 && this.drawCooldown <= 0) {
      this.scopeLevel = ((this.scopeLevel + 1) % 3) as 0 | 1 | 2;
      this.audio.playScope();
    }
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.drawCooldown = Math.max(0, this.drawCooldown - dt);
    const trigger = this.input.consumeAction('fire');
    const wantsFire = canControl && (this.roundState === 'live' || this.roundState === 'bomb_planted') &&
      this.actionProgress === 0 && (trigger || currentStats.automatic && this.input.isActionDown('fire'));
    if (wantsFire && this.fireCooldown <= 0 && this.drawCooldown <= 0 && this.reloadTimer <= 0) {
      if (!current || current.ammo > 0) this.firePlayerWeapon(current, currentStats);
      else {
        this.audio.playEmptyClick();
        this.fireCooldown = 0.25;
        if (current.reserve > 0) this.startReload(currentStats.reloadTime);
      }
    }
    this.updateBombInteraction(dt, canControl);
    this.recoil.update(dt, currentStats, this.player.getHorizontalSpeed(), this.player.isGrounded, this.player.isCrouching, this.scopeLevel);
    this.player.getEyePosition(this.tmpEye);
    this.camera.position.copy(this.tmpEye);
    this.camera.rotation.set(THREE.MathUtils.clamp(this.player.pitch + this.recoil.viewPunchPitch, -1.53, 1.53), this.player.yaw - this.recoil.viewPunchYaw, 0, 'YXZ');
    const targetFov = this.scopeLevel === 2 && currentStats.zoomLevels ? currentStats.zoomLevels[1]
      : this.scopeLevel === 1 && currentStats.zoomLevels ? currentStats.zoomLevels[0] : CAMERA.BASE_FOV;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-22 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.viewModel.update(dt, this.player.bobPhase, this.player.bobIntensity, this.player.isCrouching);
  }

  private firePlayerWeapon(inst: WeaponInstance | null, stats: ActiveStats): void {
    if (!inst || stats.id === 'knife') {
      this.fireCooldown = 60 / stats.rpm;
      this.viewModel.triggerFire(0.7, false, true);
      this.audio.playKnifeSwing();
      this.player.getEyePosition(this.tmpEye);
      this.tmpEuler.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
      this.tmpDir.set(0, 0, -1).applyEuler(this.tmpEuler).normalize();
      this.raycaster.set(this.tmpEye, this.tmpDir);
      this.raycaster.far = 2.2;
      const wall = this.raycaster.intersectObjects(this.map.raycastMeshes, false)[0];
      for (const bot of this.bots.bots) if (bot.alive) bot.model.root.updateMatrixWorld();
      const hit = this.raycaster.intersectObjects(this.bots.allHitMeshes, false)[0];
      if (hit && (!wall || hit.distance < wall.distance)) {
        const bot = this.bots.getBotById(hit.object.userData.botId);
        if (bot?.alive && bot.team !== this.playerTeam) {
          const zone = hit.object.userData.hitZone as HitZone;
          const result = calculateDamage(stats, zone, hit.distance, bot);
          bot.hp = Math.max(0, bot.hp - result.healthDamage);
          bot.armor = Math.max(0, bot.armor - result.armorDamage);
          const normal = this.tmpDir.clone().negate();
          this.effects.spawnEntityHit(hit.point, normal, zone === 'head', result.helmetHit);
          this.audio.playHit(zone === 'head', result.helmetHit, result.lethal);
          this.hitFeedback = { id: this.nextHitId++, headshot: zone === 'head', kill: result.lethal, armored: result.armoredHit, damage: result.healthDamage, zone };
          this.hitFeedbackTimer = 0.28;
          if (result.lethal) {
            this.effects.spawnKillEffect(bot.position, zone === 'head');
            this.killNotice = { id: this.nextKillNoticeId++, victim: bot.name, headshot: zone === 'head', weapon: stats.name };
            this.killNoticeTimer = 1.9;
            this.pushKillFeed(this.profile.snapshot().name, this.playerTeam, bot.name, bot.team, 'knife', stats.name, zone === 'head', true, false);
            this.bots.killBot(bot, this.player.position);
            this.kills++;
            if (zone === 'head') this.headshots++;
            this.money = Math.min(ROUND.MAX_MONEY, this.money + 300);
          }
        }
      } else if (wall) {
        this.effects.spawnWallImpact(wall.point, this.tmpDir.clone().negate());
      }
      this.emitSnapshot();
      return;
    }
    inst.ammo--;
    this.bots.noise(this.player.position, this.playerTeam, true);
    this.fireCooldown = 60 / stats.rpm;

    const hSpeed = this.player.getHorizontalSpeed();
    const spread = this.recoil.registerShot(
      stats,
      hSpeed,
      this.player.isGrounded,
      this.player.isCrouching,
      this.scopeLevel
    );

    // Bullet ray uses player's raw aim + deterministic spray pattern + random inaccuracy
    this.player.getEyePosition(this.tmpEye);
    this.tmpEuler.set(this.player.pitch + spread.pitchOffset, this.player.yaw - spread.yawOffset, 0, 'YXZ');
    this.tmpDir.set(0, 0, -1).applyEuler(this.tmpEuler).normalize();

    this.raycaster.set(this.tmpEye, this.tmpDir);
    this.raycaster.far = 160;

    const worldHits = this.raycaster.intersectObjects(this.map.raycastMeshes, false);
    for (const b of this.bots.bots) if (b.alive) b.model.root.updateMatrixWorld();
    const botHits = this.raycaster.intersectObjects(this.bots.allHitMeshes, false);

    const closestWorld = worldHits[0];
    const closestBot = botHits[0];

    // Tracer origin slightly offset to right-lower barrel line
    const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    const tracerFrom = this.tmpEye
      .clone()
      .addScaledVector(right, this.scopeLevel > 0 ? 0 : 0.18)
      .add(new THREE.Vector3(0, this.scopeLevel > 0 ? -0.05 : -0.14, 0))
      .addScaledVector(this.tmpDir, 0.55);

    if (closestBot && (!closestWorld || closestBot.distance < closestWorld.distance)) {
      const botId = closestBot.object.userData.botId as string;
      const zone = (closestBot.object.userData.hitZone as HitZone) || 'chest';
      const bot = this.bots.getBotById(botId);
      const normal = closestBot.face?.normal
        ? closestBot.face.normal.clone().transformDirection(closestBot.object.matrixWorld)
        : this.tmpDir.clone().negate();

      this.effects.spawnTracer(tracerFrom, closestBot.point);

      if (bot && bot.alive && bot.team !== this.playerTeam) {
        const res = calculateDamage(stats, zone, closestBot.distance, {
          hp: bot.hp,
          armor: bot.armor,
          hasHelmet: bot.hasHelmet,
        });
        bot.hp = Math.max(0, bot.hp - res.healthDamage);
        bot.armor = Math.max(0, bot.armor - res.armorDamage);
        if (res.helmetHit && bot.armor === 0) {
          bot.hasHelmet = false;
          bot.helmetMesh.visible = false;
        }
        bot.spottedTimer = 4.0;

        this.effects.spawnEntityHit(closestBot.point, normal, zone === 'head', res.helmetHit);
        this.audio.playHit(zone === 'head', res.helmetHit, res.lethal);

        this.hitFeedback = {
          id: this.nextHitId++,
          headshot: zone === 'head',
          kill: res.lethal,
          armored: res.armoredHit,
          damage: res.healthDamage,
          zone,
        };
        this.hitFeedbackTimer = 0.28;


        if (res.lethal) {
          this.effects.spawnKillEffect(bot.position, zone === 'head');
          this.killNotice = { id: this.nextKillNoticeId++, victim: bot.name, headshot: zone === 'head', weapon: stats.name };
          this.killNoticeTimer = 1.9;
          this.pushKillFeed(this.profile.snapshot().name, this.playerTeam, bot.name, bot.team, stats.id, stats.name, zone === 'head', true, false);
          this.bots.killBot(bot, this.player.position);
          this.kills++;
          if (zone === 'head') this.headshots++;
          this.money = Math.min(ROUND.MAX_MONEY, this.money + stats.killAward);
        }
      } else if (bot && bot.alive && bot.team === this.playerTeam) {
        // Team damage is disabled.
        this.effects.spawnWallImpact(closestBot.point, normal);
      }
    } else if (closestWorld) {
      const normal = closestWorld.face?.normal
        ? closestWorld.face.normal.clone().transformDirection(closestWorld.object.matrixWorld)
        : this.tmpDir.clone().negate();
      this.effects.spawnTracer(tracerFrom, closestWorld.point);
      this.effects.spawnWallImpact(closestWorld.point, normal);
    } else {
      this.effects.spawnTracer(tracerFrom, this.tmpEye.clone().addScaledVector(this.tmpDir, 90));
    }

    this.viewModel.triggerFire(stats.recoilScale, stats.id === 'awp');
    this.audio.playShot(stats.id, 1);

    // Classic AWP bolt-cycle unscope
    if (stats.id === 'awp' && this.scopeLevel > 0) {
      this.scopeLevel = 0;
    }

    if (inst.ammo === 0 && inst.reserve > 0) {
      this.startReload(stats.reloadTime);
    }
    this.emitSnapshot();
  }

  private startReload(duration: number): void {
    this.scopeLevel = 0;
    this.reloadDuration = duration;
    this.reloadTimer = duration;
    this.audio.playReload(duration);
  }

  private equipSlot(slot: WeaponSlot, force = false): void {
    const inst = slot === 'primary' ? this.primary : slot === 'secondary' ? this.secondary : null;
    if (slot !== 'melee' && !inst) return;
    if (!force && this.activeSlot === slot) return;
    this.activeSlot = slot;
    this.scopeLevel = 0;
    this.reloadTimer = 0;
    this.viewModel.setReloadProgress(-1);
    this.recoil.reset();
    if (slot === 'melee') {
      this.drawCooldown = KNIFE.drawTime * 0.72;
      this.viewModel.setActiveWeapon('knife', 'default', KNIFE.drawTime);
    } else {
      const stats = WEAPONS[inst!.id];
      this.drawCooldown = stats.drawTime * 0.72;
      this.viewModel.setActiveWeapon(inst!.id, this.equippedSkins[inst!.id] ?? 'default', stats.drawTime);
    }
    this.audio.playDraw();
  }

  private updateBombInteraction(dt: number, canControl: boolean): void {
    // Allow human T player to pick up dropped C4 automatically
    if (
      this.playerTeam === 'T' &&
      !this.hasBomb &&
      this.roundState === 'live' &&
      this.bots.dropped &&
      this.player.position.distanceTo(this.bots.dropped) < 1.5
    ) {
      this.hasBomb = true;
      this.bots.plan.loose = null;
      this.audio.playDraw();
    }

    const holding = canControl && this.input.isActionDown('use');
    const site = this.getPlayerBombSite();

    // T plants C4
    if (
      this.playerTeam === 'T' &&
      this.hasBomb &&
      this.roundState === 'live' &&
      site && this.player.isGrounded &&
      holding
    ) {
      this.actionProgress += dt / ROUND.PLANT_TIME;
      if (this.actionProgress >= 1) {
        this.plantBomb(site, this.player.position.clone());
        this.hasBomb = false;
        this.money = Math.min(ROUND.MAX_MONEY, this.money + ROUND.BOMB_PLANT_REWARD);
        this.actionProgress = 0;
          }
      return;
    }

    // CT defuses C4
    if (
      this.playerTeam === 'CT' &&
      this.roundState === 'bomb_planted' &&
      this.bombPos &&
      this.player.position.distanceTo(this.bombPos) < 2.6 &&
      holding
    ) {
      this.actionProgress += dt / ROUND.DEFUSE_TIME;
      if (this.actionProgress >= 1) {
        this.defuseBomb('SEN');
        this.money = Math.min(ROUND.MAX_MONEY, this.money + ROUND.BOMB_DEFUSE_REWARD);
        this.actionProgress = 0;
          }
      return;
    }

    this.actionProgress = 0;
  }

  private plantBomb(site: 'A' | 'B', pos: THREE.Vector3): void {
    this.roundState = 'bomb_planted';
    this.bombPlantedSite = site;
    this.bombPos = pos.clone();
    this.bombTimer = ROUND.BOMB_TIME;
    this.bombBeepAccum = 0;
    this.effects.setC4(true, pos);
    this.audio.playBombPlanted();
    this.emitSnapshot();
  }

  private defuseBomb(defuserName: string): void {
    this.effects.setC4(false);
    this.audio.playBombDefused();
    this.endRound('CT', `C4 ${defuserName} tarafından imha edildi!`);
  }

  private updateBots(dt: number): void {
    const frozen =
      this.roundState === 'freezetime' ||
      this.roundState === 'round_over' ||
      this.roundState === 'match_over';

    this.player.getEyePosition(this.tmpEye);
    this.bots.update(
      dt,
      frozen,
      {
        id: 'player',
        pos: this.player.position,
        eyePos: this.tmpEye,
        team: this.playerTeam,
        alive: this.alive,
        hasBomb: this.hasBomb,
        yaw: this.player.yaw,
      },
      {
        planted: this.roundState === 'bomb_planted',
        site: this.bombPlantedSite,
        pos: this.bombPos,
        seconds: this.bombTimer,
      },
      {
        step: volume => this.audio.playFootstep(volume),
        shot: ev => this.handleBotShot(ev),
        plant: (bot, site) => { if (this.roundState === 'live') this.plantBomb(site, bot.position); },
        defuse: bot => { if (this.roundState === 'bomb_planted') this.defuseBomb(bot.name); },
      }
    );
    if (this.roundState === 'live' && this.effects.c4Group.visible !== !!this.bots.dropped) {
      this.effects.setC4(!!this.bots.dropped, this.bots.dropped ?? undefined);
    }
  }

  private handleBotShot(ev: BotShotEvent): void {
    if (this.roundState !== 'live' && this.roundState !== 'bomb_planted') return;
    const stats = WEAPONS[ev.weaponId];
    this.effects.spawnTracer(ev.origin, ev.hitPoint, ev.shooter.team === 'CT' ? 0x9fd4ff : 0xffd185);

    const distToPlayer = ev.origin.distanceTo(this.player.position);
    const atten = Math.max(0.05, 1 - distToPlayer / 62);
    this.audio.playShot(ev.weaponId, atten * 0.55);

    if (!ev.hitZone) return;

    if (ev.targetType === 'player' && this.alive) {
      const dist = ev.origin.distanceTo(this.player.position);
      const res = calculateDamage(stats, ev.hitZone, dist, {
        hp: this.hp,
        armor: this.armor,
        hasHelmet: this.hasHelmet,
      });
      const dmg = res.healthDamage;
      this.hp = Math.max(0, this.hp - dmg);
      this.armor = Math.max(0, this.armor - res.armorDamage);
      if (res.helmetHit && this.armor === 0) this.hasHelmet = false;

      this.damageFlash = Math.min(1, this.damageFlash + 0.55);
      const toShooter = Math.atan2(
        -(ev.origin.x - this.player.position.x),
        -(ev.origin.z - this.player.position.z)
      );
      this.damageAngle = toShooter - this.player.yaw;
      this.audio.playPlayerHurt();

      if (this.hp <= 0) {
        this.alive = false;
        this.actionProgress = 0;
        if (this.hasBomb) this.bots.dropDevice(this.player.position);
        this.hasBomb = false;
        this.scopeLevel = 0;
        this.deaths++;
        this.pushKillFeed(ev.shooter.name, ev.shooter.team, this.profile.snapshot().name, this.playerTeam, ev.weaponId, stats.name, ev.hitZone === 'head', false, true);
      }
      this.emitSnapshot();
    } else if (ev.targetType === 'bot' && ev.targetBot && ev.targetBot.alive) {
      const target: BotEntity = ev.targetBot;
      const dist = ev.origin.distanceTo(target.position);
      const res = calculateDamage(stats, ev.hitZone, dist, {
        hp: target.hp,
        armor: target.armor,
        hasHelmet: target.hasHelmet,
      });
      target.hp = Math.max(0, target.hp - res.healthDamage);
      target.armor = Math.max(0, target.armor - res.armorDamage);
      if (res.lethal) {
        this.effects.spawnKillEffect(target.position, ev.hitZone === 'head');
        this.pushKillFeed(ev.shooter.name, ev.shooter.team, target.name, target.team, ev.weaponId, stats.name, ev.hitZone === 'head', false, false);
        this.bots.killBot(target, ev.origin);
      }
    }
  }

  // ---- Rendering (Dual-Pass: World + Clip-Free Viewmodel) ----

  private render(showViewModel: boolean): void {
    this.pipeline.render(showViewModel);
  }

  // ---- Helpers & Snapshot ----

  private pushKillFeed(
    killer: string,
    killerTeam: Team,
    victim: string,
    victimTeam: Team,
    weaponId: EquippedWeaponId,
    weaponName: string,
    headshot: boolean,
    isPlayerKill: boolean,
    isPlayerVictim: boolean
  ): void {
    const entry: KillFeedEntry = {
      id: this.nextKillFeedId++,
      killer,
      killerTeam,
      victim,
      victimTeam,
      weaponId,
      weaponName,
      weaponCategory: getWeaponCategory(weaponId),
      headshot,
      isPlayerKill,
      isPlayerVictim,
      age: 0,
      ttl: KILL_FEED_TTL,
    };
    this.killFeed = [...this.killFeed, entry].slice(-KILL_FEED_MAX);
  }

  private getActiveWeapon(): WeaponInstance | null {
    if (this.activeSlot === 'melee') return null;
    if (this.activeSlot === 'primary' && this.primary) return this.primary;
    if (this.secondary) return this.secondary;
    return null;
  }

  private inZone(x: number, z: number, r: ZoneRect): boolean {
    return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
  }

  private isInBuyZone(): boolean {
    const z = this.playerTeam === 'T' ? this.map.buyZones.T : this.map.buyZones.CT;
    return this.inZone(this.player.position.x, this.player.position.z, z);
  }

  private canPlayerBuy(): boolean {
    if (!this.alive || this.roundState === 'match_over' || this.roundState === 'round_over') return false;
    return (
      this.isInBuyZone() &&
      (this.roundState === 'freezetime' || this.roundElapsed <= ROUND.BUY_TIME)
    );
  }

  private getPlayerBombSite(): 'A' | 'B' | null {
    const { x, z } = this.player.position;
    if (this.inZone(x, z, this.map.bombSites.A)) return 'A';
    if (this.inZone(x, z, this.map.bombSites.B)) return 'B';
    return null;
  }

  private countAlive(team: Team): number {
    let n = this.playerTeam === team && this.alive ? 1 : 0;
    for (const b of this.bots.bots) {
      if (b.team === team && b.alive) n++;
    }
    return n;
  }

  private getAliveArray(team: Team): boolean[] {
    const arr = [false, false, false, false, false];
    if (this.playerTeam === team) arr[0] = this.alive;
    for (const b of this.bots.bots) {
      if (b.team === team) arr[b.slotIndex] = b.alive;
    }
    return arr;
  }

  private emitSnapshot(): void {
    const active = this.getActiveWeapon();
    const radarBlips: RadarBlip[] = [];

    const botCarrier = this.bots.getBombCarrier();
    const bombCarrierName =
      this.playerTeam === 'T'
        ? this.hasBomb
          ? this.profile.snapshot().name
          : botCarrier?.name ?? null
        : null;

    if (this.alive) {
      radarBlips.push({
        x: this.player.position.x,
        z: this.player.position.z,
        yaw: this.player.yaw,
        team: this.playerTeam,
        isPlayer: true,
        alive: true,
        spotted: true,
        hasBomb: this.hasBomb,
      });
    }
    for (const b of this.bots.bots) {
      if (!b.alive) continue;
      const isAlly = b.team === this.playerTeam;
      if (isAlly || b.spottedTimer > 0) {
        radarBlips.push({
          x: b.position.x,
          z: b.position.z,
          yaw: b.yaw,
          team: b.team,
          isPlayer: false,
          alive: true,
          spotted: true,
          hasBomb: isAlly && b.hasBomb,
        });
      }
    }

    this.onSnapshot({
      phase: this.phase,
      roundState: this.roundState,
      roundTimer: Math.max(0, this.roundTimer),
      bombTimer: Math.max(0, this.bombTimer),
      scoreT: this.scoreT,
      scoreCT: this.scoreCT,
      playerTeam: this.playerTeam,
      aliveT: this.getAliveArray('T'),
      aliveCT: this.getAliveArray('CT'),
      hp: this.hp,
      armor: this.armor,
      hasHelmet: this.hasHelmet,
      money: this.money,
      alive: this.alive,
      activeSlot: this.activeSlot,
      primary: this.primary ? { ...this.primary } : null,
      secondary: this.secondary ? { ...this.secondary } : null,
      activeWeaponId: active?.id ?? 'knife',
      ammo: active?.ammo ?? null,
      reserve: active?.reserve ?? null,
      reloading: this.reloadTimer > 0,
      reloadProgress: this.reloadTimer > 0 ? 1 - this.reloadTimer / this.reloadDuration : 0,
      scopeLevel: this.scopeLevel,
      crosshairGapPx: this.recoil.getCrosshairGapPx(this.camera.fov, window.innerHeight),
      canBuy: this.canPlayerBuy(),
      inBombSite: this.getPlayerBombSite(),
      hasBomb: this.hasBomb,
      bombCarrierName,
      canDefuse: this.playerTeam === 'CT' && this.roundState === 'bomb_planted' && !!this.bombPos && this.player.position.distanceTo(this.bombPos) < 2.6,
      actionProgress: this.actionProgress,
      hitFeedback: this.hitFeedback,
      killNotice: this.killNotice,
      killFeed: this.killFeed,
      damageFlash: this.damageFlash,
      damageAngle: this.damageAngle,
      radarBlips,
      bombPos: this.roundState === 'bomb_planted' && this.bombPos
        ? { x: this.bombPos.x, z: this.bombPos.z }
        : this.playerTeam === 'T' && this.bots.dropped
          ? { x: this.bots.dropped.x, z: this.bots.dropped.z }
          : null,
      canSpectate: this.bots.bots.some(bot => bot.alive && bot.team === this.playerTeam),
    });
  }

  private handleVisibility = () => {
    if (document.hidden && (this.phase === 'playing' || this.phase === 'buy')) this.togglePause();
  };

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.pipeline.resize();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewModel.setAspect(w / h);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.input.dispose();
    this.bots.dispose();
    this.pipeline.dispose();
    this.skinGen.dispose();
    for (const scene of [this.scene, this.viewModel.scene]) {
      scene.traverse(node => {
        if (node instanceof THREE.DirectionalLight) node.shadow.dispose();
        if (node instanceof THREE.Mesh || node instanceof THREE.Points || node instanceof THREE.Line) {
          node.geometry.dispose();
          for (const mat of [node.material].flat()) {
            for (const value of Object.values(mat)) if (value instanceof THREE.Texture) value.dispose();
            mat.dispose();
          }
        }
      });
    }
    this.renderer.dispose();
  }
}
