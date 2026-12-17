import * as THREE from 'three';
import { PHYSICS } from '../core/constants';
import type { WeaponStats } from '../types';
type RecoilWeapon = Omit<WeaponStats, 'id' | 'slot'>;

export interface ShotSpreadResult {
  yawOffset: number; // radians to apply to bullet ray
  pitchOffset: number; // radians (positive = upward)
}

/**
 * CS2-style deterministic spray pattern + dynamic movement inaccuracy system.
 *
 * - Standing still (or below counter-strafe threshold) yields crisp, near-zero spread.
 * - Running or jumping sharply widens the inaccuracy cone.
 * - Sustained firing advances through each weapon's fixed, learnable 2D spray pattern.
 * - Visual camera punch tracks ~45% of the bullet recoil (classic CS2 feel),
 *   allowing skilled players to pull down along the inverse pattern.
 */
export class RecoilSystem {
  public shotIndex = 0;
  public fireInaccuracy = 0;
  public timeSinceLastShot = 99;

  // Current smoothed bullet-pattern recoil offset (radians)
  public patternYaw = 0;
  public patternPitch = 0;

  // Visual camera punch (radians)
  public viewPunchYaw = 0;
  public viewPunchPitch = 0;

  // Instantaneous total inaccuracy (radians) for HUD crosshair readout
  public currentInaccuracy = 0;

  public reset(): void {
    this.shotIndex = 0;
    this.fireInaccuracy = 0;
    this.timeSinceLastShot = 99;
    this.patternYaw = 0;
    this.patternPitch = 0;
    this.viewPunchYaw = 0;
    this.viewPunchPitch = 0;
    this.currentInaccuracy = 0;
  }

  public update(
    dt: number,
    weapon: RecoilWeapon,
    horizSpeed: number,
    isGrounded: boolean,
    isCrouching: boolean,
    scopeLevel: 0 | 1 | 2
  ): void {
    this.timeSinceLastShot += dt;

    // Decay accumulated firing inaccuracy exponentially
    const decayRate = 1 / Math.max(0.12, weapon.recoveryTime);
    const decay = Math.exp(-decayRate * dt * 2.4);
    this.fireInaccuracy *= decay;

    // If player paused shooting slightly longer than fire cycle, recover spray index smoothly
    const fireInterval = 60 / weapon.rpm;
    if (this.timeSinceLastShot > fireInterval * 1.65) {
      const resetSpeed = 1 - Math.exp(-8.5 * dt);
      this.patternYaw = THREE.MathUtils.lerp(this.patternYaw, 0, resetSpeed);
      this.patternPitch = THREE.MathUtils.lerp(this.patternPitch, 0, resetSpeed);
      if (this.timeSinceLastShot > Math.max(0.32, weapon.recoveryTime * 1.05)) {
        this.shotIndex = 0;
      }
    }

    // Smoothly relax visual camera punch toward half of current pattern (or 0 when idle)
    const punchDecay = 1 - Math.exp(-11 * dt);
    this.viewPunchYaw = THREE.MathUtils.lerp(this.viewPunchYaw, this.patternYaw * 0.42, punchDecay);
    this.viewPunchPitch = THREE.MathUtils.lerp(this.viewPunchPitch, this.patternPitch * 0.42, punchDecay);

    // Compute live stance/movement inaccuracy
    this.currentInaccuracy = this.computeInaccuracy(
      weapon,
      horizSpeed,
      isGrounded,
      isCrouching,
      scopeLevel
    );
  }

  public computeInaccuracy(
    weapon: RecoilWeapon,
    horizSpeed: number,
    isGrounded: boolean,
    isCrouching: boolean,
    scopeLevel: 0 | 1 | 2
  ): number {
    let inacc = isCrouching ? weapon.baseInaccuracyCrouch : weapon.baseInaccuracyStand;

    // Unscoped sniper penalty
    if (weapon.zoomLevels && scopeLevel === 0 && weapon.unscopedInaccuracy) {
      inacc += weapon.unscopedInaccuracy;
    }

    // Airborne penalty
    if (!isGrounded) {
      inacc += weapon.jumpInaccuracy;
    } else if (horizSpeed > PHYSICS.ACCURATE_SPEED_THRESHOLD) {
      // CS2 counter-strafe rule: below ~34% max speed is full accuracy; ramps steeply above
      const t = Math.min(
        1,
        (horizSpeed - PHYSICS.ACCURATE_SPEED_THRESHOLD) /
          Math.max(1, weapon.moveSpeed - PHYSICS.ACCURATE_SPEED_THRESHOLD)
      );
      inacc += weapon.moveInaccuracy * (t * 0.65 + t * t * 0.35);
    }

    inacc += this.fireInaccuracy;
    return inacc;
  }

  /**
   * Call right when firing a shot. Returns exact angular offset for the bullet ray
   * relative to the player's raw aim (before visual punch).
   */
  public registerShot(
    weapon: RecoilWeapon,
    horizSpeed: number,
    isGrounded: boolean,
    isCrouching: boolean,
    scopeLevel: 0 | 1 | 2
  ): ShotSpreadResult {
    const pattern = weapon.sprayPattern;
    const idx = Math.min(this.shotIndex, pattern.length - 1);
    const [pYaw, pPitch] = pattern[idx];

    // Update current pattern target
    this.patternYaw = pYaw;
    this.patternPitch = pPitch;

    // Random dispersion inside current inaccuracy disk (Gaussian-like center bias)
    const inacc = this.computeInaccuracy(weapon, horizSpeed, isGrounded, isCrouching, scopeLevel);
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * inacc;
    const randYaw = Math.cos(angle) * radius;
    const randPitch = Math.sin(angle) * radius;

    // Apply crisp immediate viewpunch kick
    const kickPitch = 0.009 * weapon.recoilScale;
    const kickYaw = (pYaw - this.viewPunchYaw) * 0.25 + (Math.random() - 0.5) * 0.002 * weapon.recoilScale;
    this.viewPunchPitch = Math.min(0.14, this.viewPunchPitch + kickPitch);
    this.viewPunchYaw += kickYaw;

    // Advance spray index & add firing bloom
    this.shotIndex = Math.min(pattern.length - 1, this.shotIndex + 1);
    this.fireInaccuracy = Math.min(0.06, this.fireInaccuracy + weapon.fireInaccuracy);
    this.timeSinceLastShot = 0;

    return {
      yawOffset: pYaw + randYaw,
      pitchOffset: pPitch + randPitch,
    };
  }

  public getCrosshairGapPx(fovDeg: number, viewportHeight: number): number {
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    const pxPerRad = viewportHeight / (2 * Math.tan(fovRad / 2));
    const total = this.currentInaccuracy + this.patternPitch * 0.08;
    return Math.max(4, Math.min(68, 4 + total * pxPerRad * 0.72));
  }
}
