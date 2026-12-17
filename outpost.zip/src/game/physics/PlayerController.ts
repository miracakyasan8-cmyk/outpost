import * as THREE from 'three';
import { PHYSICS } from '../core/constants';
import type { BoxCollider } from '../types';

export interface MoveInput {
  forward: number; // -1..1
  right: number; // -1..1
  jump: boolean;
  crouch: boolean;
  walk: boolean;
}

export interface PlayerStepEvents {
  jumped: boolean;
  landed: boolean;
  landSpeed: number;
  footstep: boolean;
}

/**
 * Source/CS2-inspired first-person character controller with:
 * - Crisp ground acceleration & friction
 * - Dedicated counter-strafing deceleration boost (tapping opposite key stops dead fast)
 * - Silent walking (Shift), crouching (Ctrl/C) with ceiling clearance check, and jumping
 * - Smooth sliding cylinder-vs-AABB collision with automatic step-up for low curbs/platforms
 */
export class PlayerController {
  public position = new THREE.Vector3(0, 0, 0); // Feet center
  public velocity = new THREE.Vector3(0, 0, 0);
  public yaw = 0; // radians, 0 looks toward -Z
  public pitch = 0; // radians, clamped [-PI/2+eps, PI/2-eps]

  public isGrounded = true;
  public isCrouching = false;
  public isWalking = false;
  public crouchAmount = 0; // 0 = standing, 1 = crouched
  public eyeHeight: number = PHYSICS.STAND_EYE_HEIGHT;

  public bobPhase = 0;
  public bobIntensity = 0;
  public landingDip = 0;

  private stepDistanceAccum = 0;
  private wasGrounded = true;
  private readonly wishDir = new THREE.Vector3();
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();

  public spawn(pos: THREE.Vector3, yaw: number): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.isGrounded = true;
    this.wasGrounded = true;
    this.isCrouching = false;
    this.isWalking = false;
    this.crouchAmount = 0;
    this.eyeHeight = PHYSICS.STAND_EYE_HEIGHT;
    this.landingDip = 0;
    this.stepDistanceAccum = 0;
  }

  public addLookDelta(dxRad: number, dyRad: number): void {
    this.yaw -= dxRad;
    this.pitch -= dyRad;
    const maxPitch = Math.PI * 0.492;
    if (this.pitch > maxPitch) this.pitch = maxPitch;
    if (this.pitch < -maxPitch) this.pitch = -maxPitch;
  }

  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  public getCurrentHeight(): number {
    return THREE.MathUtils.lerp(PHYSICS.STAND_HEIGHT, PHYSICS.CROUCH_HEIGHT, this.crouchAmount);
  }

  public getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + this.eyeHeight - this.landingDip, this.position.z);
  }

  public step(
    dt: number,
    input: MoveInput,
    weaponMaxSpeed: number,
    colliders: BoxCollider[],
    frozen: boolean
  ): PlayerStepEvents {
    const events: PlayerStepEvents = {
      jumped: false,
      landed: false,
      landSpeed: 0,
      footstep: false,
    };

    // Handle crouch transition (prevent standing up inside low tunnel/ceiling)
    const wantsCrouch = input.crouch;
    if (wantsCrouch) {
      this.isCrouching = true;
    } else if (this.isCrouching) {
      if (this.canStandAt(this.position.x, this.position.y, this.position.z, colliders)) {
        this.isCrouching = false;
      }
    }

    const targetCrouch = this.isCrouching ? 1 : 0;
    this.crouchAmount = THREE.MathUtils.lerp(
      this.crouchAmount,
      targetCrouch,
      1 - Math.exp(-PHYSICS.CROUCH_LERP_SPEED * dt)
    );
    this.eyeHeight = THREE.MathUtils.lerp(
      PHYSICS.STAND_EYE_HEIGHT,
      PHYSICS.CROUCH_EYE_HEIGHT,
      this.crouchAmount
    );

    // Build wish direction on XZ plane from yaw
    this.forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const fwd = frozen ? 0 : input.forward;
    const rgt = frozen ? 0 : input.right;
    this.wishDir
      .set(0, 0, 0)
      .addScaledVector(this.forwardVec, fwd)
      .addScaledVector(this.rightVec, rgt);

    const wishLen = this.wishDir.length();
    if (wishLen > 0.0001) {
      this.wishDir.divideScalar(wishLen);
    }

    // Effective max speed
    this.isWalking = input.walk && !this.isCrouching && this.isGrounded;
    let maxSpeed = weaponMaxSpeed;
    if (this.isCrouching) {
      maxSpeed *= PHYSICS.CROUCH_SPEED_MULT;
    } else if (input.walk) {
      maxSpeed *= PHYSICS.WALK_SPEED_MULT;
    }

    if (frozen) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    } else if (this.isGrounded) {
      this.applyGroundFriction(dt);
      if (wishLen > 0.0001) {
        // Counter-strafe detection: pushing strongly opposite to current velocity
        const horizSpeed = this.getHorizontalSpeed();
        let accel: number = PHYSICS.GROUND_ACCEL;
        if (horizSpeed > 0.6) {
          const dot =
            (this.velocity.x * this.wishDir.x + this.velocity.z * this.wishDir.z) / horizSpeed;
          if (dot < -0.25) {
            accel = PHYSICS.COUNTER_STRAFE_ACCEL;
          }
        }
        this.accelerate(this.wishDir, maxSpeed, accel, dt);
      }

      // Jump (classic CS2 single crisp impulse)
      if (input.jump) {
        this.velocity.y = PHYSICS.JUMP_VELOCITY;
        this.isGrounded = false;
        events.jumped = true;
      }
    } else {
      // Air strafing (light control, keeps movement authentic)
      if (wishLen > 0.0001) {
        const wishSpeed = Math.min(maxSpeed, PHYSICS.AIR_MAX_WISH);
        this.accelerate(this.wishDir, wishSpeed, PHYSICS.AIR_ACCEL * 4.5, dt);
      }
      this.velocity.y -= PHYSICS.GRAVITY * dt;
    }

    // Integrate & collide (horizontal first with step-up, then vertical)
    const prevYVel = this.velocity.y;
    this.moveHorizontal(this.velocity.x * dt, this.velocity.z * dt, colliders);
    this.moveVertical(this.velocity.y * dt, colliders);

    // Landing feedback
    if (!this.wasGrounded && this.isGrounded && prevYVel < -2.2) {
      events.landed = true;
      events.landSpeed = Math.abs(prevYVel);
      this.landingDip = Math.min(0.16, Math.abs(prevYVel) * 0.014);
      // Slight CS2 landing speed tag
      this.velocity.x *= 0.72;
      this.velocity.z *= 0.72;
    }
    this.wasGrounded = this.isGrounded;

    // Recover landing dip smoothly
    this.landingDip = THREE.MathUtils.lerp(this.landingDip, 0, 1 - Math.exp(-12 * dt));

    // Viewmodel bob & audible footsteps (silent when walking or crouching!)
    const hSpeed = this.getHorizontalSpeed();
    if (this.isGrounded && hSpeed > 0.4) {
      const rate = this.isCrouching ? 7.5 : this.isWalking ? 8.5 : 12.2;
      this.bobPhase += dt * rate * (hSpeed / Math.max(2.5, weaponMaxSpeed));
      const targetBob = Math.min(1, hSpeed / 5.5) * (this.isCrouching ? 0.4 : this.isWalking ? 0.45 : 1.0);
      this.bobIntensity = THREE.MathUtils.lerp(this.bobIntensity, targetBob, 1 - Math.exp(-10 * dt));

      if (!this.isWalking && !this.isCrouching && hSpeed > 2.6) {
        this.stepDistanceAccum += hSpeed * dt;
        if (this.stepDistanceAccum >= 2.35) {
          this.stepDistanceAccum = 0;
          events.footstep = true;
        }
      }
    } else {
      this.bobIntensity = THREE.MathUtils.lerp(this.bobIntensity, 0, 1 - Math.exp(-10 * dt));
      this.stepDistanceAccum = 1.2;
    }

    return events;
  }

  private applyGroundFriction(dt: number): void {
    const speed = this.getHorizontalSpeed();
    if (speed < 0.001) {
      this.velocity.x = 0;
      this.velocity.z = 0;
      return;
    }
    const control = speed < PHYSICS.STOP_SPEED ? PHYSICS.STOP_SPEED : speed;
    const drop = control * PHYSICS.GROUND_FRICTION * dt;
    let newSpeed = speed - drop;
    if (newSpeed < 0) newSpeed = 0;
    const scale = newSpeed / speed;
    this.velocity.x *= scale;
    this.velocity.z *= scale;
  }

  private accelerate(wishDir: THREE.Vector3, wishSpeed: number, accel: number, dt: number): void {
    const currentSpeed = this.velocity.x * wishDir.x + this.velocity.z * wishDir.z;
    const addSpeed = wishSpeed - currentSpeed;
    if (addSpeed <= 0) return;
    let accelSpeed = accel * wishSpeed * dt;
    if (accelSpeed > addSpeed) accelSpeed = addSpeed;
    this.velocity.x += accelSpeed * wishDir.x;
    this.velocity.z += accelSpeed * wishDir.z;
  }

  private moveHorizontal(dx: number, dz: number, colliders: BoxCollider[]): void {
    const r = PHYSICS.PLAYER_RADIUS;
    const h = this.getCurrentHeight();

    // Try moving X
    if (dx !== 0) {
      const targetX = this.position.x + dx;
      if (!this.collidesAt(targetX, this.position.y, this.position.z, r, h, colliders)) {
        this.position.x = targetX;
      } else if (
        this.isGrounded &&
        this.tryStepUp(targetX, this.position.z, r, h, colliders)
      ) {
        this.position.x = targetX;
      } else {
        this.velocity.x = 0;
      }
    }

    // Try moving Z
    if (dz !== 0) {
      const targetZ = this.position.z + dz;
      if (!this.collidesAt(this.position.x, this.position.y, targetZ, r, h, colliders)) {
        this.position.z = targetZ;
      } else if (
        this.isGrounded &&
        this.tryStepUp(this.position.x, targetZ, r, h, colliders)
      ) {
        this.position.z = targetZ;
      } else {
        this.velocity.z = 0;
      }
    }
  }

  private tryStepUp(
    tx: number,
    tz: number,
    r: number,
    h: number,
    colliders: BoxCollider[]
  ): boolean {
    const stepY = this.position.y + PHYSICS.STEP_HEIGHT;
    if (this.collidesAt(tx, stepY, tz, r, h, colliders)) {
      return false;
    }
    // Find exact highest supporting surface beneath stepped feet
    let bestY = this.position.y;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.maxY <= this.position.y + 0.001 || c.maxY > stepY + 0.001) continue;
      if (this.circleOverlapsBoxXZ(tx, tz, r, c)) {
        if (c.maxY > bestY) bestY = c.maxY;
      }
    }
    if (bestY > this.position.y) {
      this.position.y = bestY;
      return true;
    }
    return false;
  }

  private moveVertical(dy: number, colliders: BoxCollider[]): void {
    const r = PHYSICS.PLAYER_RADIUS;
    const h = this.getCurrentHeight();
    const nextY = this.position.y + dy;

    if (dy <= 0) {
      // Check ground (y = 0 floor + any box top)
      let floorY = 0;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.maxY <= this.position.y + 0.08 && c.maxY > floorY) {
          if (this.circleOverlapsBoxXZ(this.position.x, this.position.z, r * 0.96, c)) {
            floorY = c.maxY;
          }
        }
      }
      if (nextY <= floorY + 0.0001) {
        this.position.y = floorY;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else {
        this.position.y = nextY;
        this.isGrounded = false;
      }
    } else {
      // Moving upward: check ceiling hits
      if (this.collidesAt(this.position.x, nextY, this.position.z, r, h, colliders)) {
        this.velocity.y = 0;
      } else {
        this.position.y = nextY;
      }
      this.isGrounded = false;
    }
  }

  private canStandAt(x: number, y: number, z: number, colliders: BoxCollider[]): boolean {
    return !this.collidesAt(x, y, z, PHYSICS.PLAYER_RADIUS, PHYSICS.STAND_HEIGHT, colliders);
  }

  private collidesAt(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    colliders: BoxCollider[]
  ): boolean {
    const eps = 0.01;
    const top = y + h;
    const bottom = y + eps;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (top <= c.minY || bottom >= c.maxY) continue;
      if (this.circleOverlapsBoxXZ(x, z, r, c)) return true;
    }
    return false;
  }

  private circleOverlapsBoxXZ(x: number, z: number, r: number, c: BoxCollider): boolean {
    const closestX = Math.max(c.minX, Math.min(x, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(z, c.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    return dx * dx + dz * dz < r * r;
  }
}
