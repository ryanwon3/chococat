import type { BuildSummary, CardId, WeaponId } from './arsenal';
import type { Expansion } from './expansion';
import type { WorkshopRanks } from '../shared/workshop';

export interface Point { x: number; y: number }
export interface RunInput { moveX: number; moveY: number; dashPressed: boolean }
export type RunStatus = 'playing' | 'paused' | 'draft' | 'ended';
export type Outcome = 'victory' | 'defeat' | 'abandoned';
export type LegacyUpgradeId = 'comet' | 'orbit' | 'wick' | 'paws' | 'magnet' | 'heart';
export type UpgradeId = CardId;
export type Ranks = Record<LegacyUpgradeId, number>;
export type RegularKind = 'mite' | 'beetle' | 'moth' | 'spider' | 'owl' | 'guard' | 'warden' | 'bud' | 'droplet' | 'skater';

export interface Player extends Point {
  hp: number;
  maxHp: number;
  ward?: number;
  facing: Point;
  dashDirection: Point;
  dashUntil: number;
  dashReadyAt: number;
  immuneUntil: number;
  cometReadyAt: number;
  movement?: Point;
}

export interface Target extends Point {
  id: number;
  hp: number;
  maxHp: number;
  radius: number;
  orbitHitAt: [number, number];
  chilledUntil?: number;
  rootedUntil?: number;
  slowedUntil?: number;
  mark?: { source: WeaponId; impactOnly: boolean; until: number };
  lastWeapon?: WeaponId;
  lastActor?: 1;
  partnerOrbitHitAt?: [number, number];
}

export interface EnemyAttack {
  kind: 'beetleWindup' | 'beetleCharge' | 'mothWindup' | 'webWindup' | 'owlWindup' | 'guardWindup' | 'skaterWindup' | 'skaterDash';
  dx: number;
  dy: number;
  until: number;
  target?: Point;
}

export interface Enemy extends Target {
  kind: RegularKind;
  contact: number;
  xp: number;
  nextAction: number;
  chargeLeft: number;
  attack: EnemyAttack | null;
  front?: Point;
  exposedUntil?: number;
  wardTargets?: number[];
  warded?: boolean;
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
  actor?: 1;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  expiresAt: number;
  hitsLeft: number;
  hitIds: number[];
  source?: WeaponId;
  cast?: number;
  secondary?: boolean;
  bonus?: boolean;
  bounces?: number;
  bankGrows?: boolean;
  canSplit?: boolean;
  mark?: boolean;
}

export interface Pickup extends Point {
  kind: 'xp' | 'heart';
  value: number;
  expiresAt: number;
}

export interface Draft {
  id: number;
  options: UpgradeId[];
  kind?: 'level' | 'pact' | 'replace';
  replacing?: import('./arsenal').PactId;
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
  build?: BuildSummary;
  online?: import('../shared/online').OnlineReport;
}

export interface RunState {
  version: string;
  mode?: 'duel' | 'duo';
  actor?: 1;
  partner?: RunState;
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
  expansion?: Expansion;
}
