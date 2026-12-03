import { newLoadout, type BuildStats, type Loadout, type PactId, type WeaponId } from './arsenal';
import type { Point, Target } from './types';

export type MajorKind = 'crab' | 'keeper' | 'astronomer' | 'telescope' | 'twins' | 'moon';
export const MAJOR_NAMES: Record<MajorKind, string> = {
  crab: 'Brass Crab', keeper: 'Orrery Keeper', astronomer: 'Silk Astronomer',
  telescope: 'Midnight Telescope', twins: 'Twin Lanterns', moon: 'Ink Moon',
};
export interface MajorPart extends Target {
  role: 'body' | 'anchor' | 'half';
  index: number;
  exposedUntil: number;
  nextAttack: number;
}
export interface MajorCue {
  kind: 'charge' | 'beam' | 'volley' | 'thread';
  from: Point;
  angle: number;
  starts: number;
  ends: number;
  fired: boolean;
  owner?: number;
}
export interface MajorEncounter {
  kind: MajorKind;
  start: number;
  parts: MajorPart[];
  cues: MajorCue[];
  recoveryUntil: number;
  split: boolean;
  cycle: number;
}

export type AreaKind = 'impact' | 'ember' | 'ring' | 'mine' | 'charge' | 'ink' | 'web';
export interface AreaEffect extends Point {
  id: number;
  kind: AreaKind;
  weapon?: WeaponId;
  radius: number;
  born: number;
  start: number;
  end: number;
  damage: number;
  nextHit: number;
  hits: number[];
  facing?: Point;
  branch?: 'a' | 'b';
  capstone?: boolean;
}
export interface Flash extends Point {
  kind: 'frost' | 'fork' | 'moth' | 'blast' | 'dash' | 'ward' | 'heal' | 'snare';
  radius: number;
  end: number;
  angle?: number;
}
export interface ExpansionView {
  loadout: Loadout;
  encounter: MajorEncounter | null;
  areas: AreaEffect[];
  flashes: Flash[];
  minibossKills: number;
}
export interface Expansion extends ExpansionView {
  damageByWeapon: BuildStats;
  nextWeaponAt: Partial<Record<WeaponId, number>>;
  nextMajor: number;
  nextEffect: number;
  pastDash: boolean;
  dashForkReadyAt: number;
  pactDue: boolean;
  replacing?: PactId;
  lastUnlockOffer: number;
  farthestEncounter?: string;
  bonusHits: Map<number, Set<number>>;
}

export function createExpansion(): Expansion {
  return {
    loadout: newLoadout(), encounter: null, areas: [], flashes: [], minibossKills: 0,
    damageByWeapon: {}, nextWeaponAt: {}, nextMajor: 0, nextEffect: 1, pastDash: false,
    dashForkReadyAt: 0, pactDue: false, lastUnlockOffer: 0, bonusHits: new Map(),
  };
}
