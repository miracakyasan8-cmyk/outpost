// CS2-calibrated Source-style movement & round constants
// Scale: 1 Three.js unit = 1 meter (approx. 39.37 Source units; 250 u/s ≈ 6.35 m/s)

export const PHYSICS = {
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  GRAVITY: 20.5, // Crisp CS2-like arc
  JUMP_VELOCITY: 7.45, // ~1.35m apex (clears 1.1m head-glitch crates cleanly with crouch-jump)
  PLAYER_RADIUS: 0.38,
  STAND_HEIGHT: 1.82,
  CROUCH_HEIGHT: 1.32,
  STAND_EYE_HEIGHT: 1.62,
  CROUCH_EYE_HEIGHT: 1.14,
  STEP_HEIGHT: 0.42, // Smooth walk-up onto low curbs/platforms
  // Source-style crisp ground dynamics enabling real counter-strafing
  GROUND_ACCEL: 11.5,
  COUNTER_STRAFE_ACCEL: 24.0, // Snappy opposite-key deceleration
  GROUND_FRICTION: 7.2,
  STOP_SPEED: 2.1,
  AIR_ACCEL: 2.6,
  AIR_MAX_WISH: 1.4,
  WALK_SPEED_MULT: 0.52, // Shift silent walk
  CROUCH_SPEED_MULT: 0.34, // Ctrl/C crouch
  ACCURATE_SPEED_THRESHOLD: 1.85, // Below ~34% of rifle speed = pinpoint accurate (CS2 rule)
  CROUCH_LERP_SPEED: 11.0,
} as const;

export const ROUND = {
  FREEZE_TIME: 4, // Competitive freeze time
  ROUND_TIME: 115, // 1:55 CS2 standard
  BUY_TIME: 25,
  BOMB_TIME: 40,
  PLANT_TIME: 3.0,
  DEFUSE_TIME: 5.0,
  ROUND_END_DELAY: 4.5,
  MAX_ROUNDS_TO_WIN: 13,
  START_MONEY_COMP: 800,
  START_MONEY_PROTO: 16000,
  MAX_MONEY: 16000,
  WIN_REWARD: 3250,
  LOSS_REWARD: 1400,
  BOMB_PLANT_REWARD: 300,
  BOMB_DEFUSE_REWARD: 300,
} as const;

export const CAMERA = {
  BASE_FOV: 74, // Vertical FOV (~106° horizontal on 16:9, matches CS2 feel)
  VIEWMODEL_FOV: 62,
  NEAR: 0.05,
  FAR: 260,
} as const;

export const HITZONE_MULTIPLIERS = {
  head: 4.0,
  chest: 1.0,
  arm: 1.0,
  stomach: 1.25,
  leg: 0.75,
} as const;

export const ARMOR_PRICES = {
  kevlar: 650,
  kevlarHelmet: 1000,
  helmetUpgrade: 350,
} as const;
