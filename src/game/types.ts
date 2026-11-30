import type { WorkshopRanks } from '../shared/workshop';

export interface Point { x: number; y: number }
export interface RunInput { moveX: number; moveY: number; dashPressed: boolean }
export type RunStatus = 'playing' | 'paused' | 'draft' | 'ended';
export type Outcome = 'victory' | 'defeat' | 'abandoned';
export type UpgradeId = 'comet' | 'orbit' | 'wick' | 'paws' | 'magnet' | 'heart';
export type Ranks = Record<UpgradeId, number>;
export type RegularKind = 'mite' | 'beetle' | 'moth';

export interface Player extends Point {
  hp: number;
  maxHp: number;
  facing: Point;
  dashDirection: Point;
  dashUntil: number;
  dashReadyAt: number;
  immuneUntil: number;
  cometReadyAt: number;
}

export interface Target extends Point {
  id: number;
  hp: number;
  maxHp: number;
  radius: number;
  orbitHitAt: [number, number];
}

export interface EnemyAttack {
  kind: 'beetleWindup' | 'beetleCharge' | 'mothWindup';
  dx: number;
  dy: number;
  until: number;
}

export interface Enemy extends Target {
  kind: RegularKind;
  contact: number;
  xp: number;
  nextAction: number;
  chargeLeft: number;
  attack: EnemyAttack | null;
}

export interface Keeper extends Target {
  cue: 'gap' | 'reverse' | null;
  gap: number;
  direction: 1 | -1;
  nextVolley: number;
  reverseAt: number | null;
}

export interface Projectile extends Point {
  friendly: boolean;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  expiresAt: number;
  hitsLeft: number;
  hitIds: number[];
}

export interface Pickup extends Point {
  kind: 'xp' | 'heart';
  value: number;
  expiresAt: number;
}

export interface Draft {
  id: number;
  options: [UpgradeId, UpgradeId, UpgradeId];
}

export interface RunStats {
  regularKills: number;
  bossKills: number;
  damageDealt: number;
}

export interface RunSummary extends RunStats {
  outcome: Outcome;
  tick: number;
  level: number;
  ranks: Readonly<Ranks>;
}

export interface RunState {
  version: string;
  workshopRanks: Readonly<WorkshopRanks>;
  tick: number;
  status: RunStatus;
  outcome: Outcome | null;
  player: Player;
  enemies: Enemy[];
  keeper: Keeper | null;
  projectiles: Projectile[];
  hostileCount: number;
  pickups: Pickup[];
  stats: RunStats;
  summary: Readonly<RunSummary> | null;
  level: number;
  xp: number;
  ranks: Ranks;
  draft: Draft | null;
  queuedDrafts: number;
  nextDraftId: number;
  nextEnemyId: number;
  waveRng: number;
  draftRng: number;
}
