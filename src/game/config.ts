export const VERSION = '0.2.0';
export const TICKS_PER_SECOND = 60;
export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 640;
export const PLAYER_RADIUS = 12;
export const PLAYER_SPEED = 180;
export const PLAYER_HP = 100;
export const DASH_MULTIPLIER = 2.8;
export const DASH_TICKS = 11;
export const DASH_COOLDOWN = 192;
export const HIT_IMMUNITY = 36;
export const COMET_RANGE = 460;
export const COMET_INTERVAL = 33;
export const COMET_DAMAGE = 12;
export const COMET_SPEED = 520;
export const ORBIT_RADIUS = 56;
export const ORBIT_PERIOD = 108;
export const ORBIT_HIT_INTERVAL = 27;
export const BATCH_INTERVAL = 180;
export const ENEMY_CAP = 120;
export const HOSTILE_CAP = 480;
export const FRIENDLY_CAP = 150;
export const KEEPER_TICK = 7200;
export const KEEPER_HP = 360;
export const KEEPER_VOLLEY = 96;
export const KEEPER_WARNING = 36;
export const KEEPER_TRANSITION = 48;
export const KEEPER_SLOTS = 18;
export const KEEPER_GAP_SIZE = 3;
export const KEEPER_RING_RADIUS = 44;
export const KEEPER_SHOT_SPEED = 155;
export const KEEPER_SHOT_DAMAGE = 14;
export const TAU = 2 * Math.PI;

export function scaledHp(base: number, tick: number, multiplier = 1): number {
  const minutes = Math.floor(tick / (60 * TICKS_PER_SECOND));
  return Math.ceil(base * (10 + minutes) / 10 * multiplier);
}

export function waveNumber(tick: number): number {
  if (tick >= KEEPER_TICK) return 4;
  if (tick >= 3600) return 3;
  return tick >= 1800 ? 2 : 1;
}
