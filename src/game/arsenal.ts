export const WEAPON_IDS = ['comet', 'orbit', 'starfall', 'prism', 'frost', 'moth', 'mine', 'fork', 'ward', 'bell', 'snare'] as const;
export type WeaponId = typeof WEAPON_IDS[number];
export type Branch = 'a' | 'b';
export const GENERAL_IDS = ['wick', 'guides', 'split', 'filament', 'aperture', 'fuse', 'feet', 'paws', 'heart', 'magnet'] as const;
export type GeneralId = typeof GENERAL_IDS[number];
export const PACT_IDS = ['compass', 'orrery', 'pressure', 'winter', 'close', 'whistle', 'afterimage', 'night'] as const;
export type PactId = typeof PACT_IDS[number];
export type CardId = WeaponId | GeneralId | `${WeaponId}:${Branch}` | `pact:${PactId}` | `replace:${PactId}` | 'supplies' | 'keep';
export interface WeaponProgress { id: WeaponId; rank: number; branch?: Branch }
export interface Loadout {
  weapons: WeaponProgress[];
  general: Partial<Record<GeneralId, number>>;
  pacts: PactId[];
}
export interface WeaponStats { damage: number; kills: number; healed?: number; absorbed?: number }
export type BuildStats = Partial<Record<WeaponId, WeaponStats>>;
export interface BuildSummary extends Loadout { damageByWeapon: BuildStats; minibossKills: number; farthestEncounter?: string }
type TextBranch = [name: string, upgrade: string, capstone: string];

export const WEAPONS: Record<WeaponId, {
  name: string; damage: number; interval: number; description: string; cadence: boolean;
  projectile?: boolean; area?: boolean; lingering?: boolean; reinforcement?: string; branches: Record<Branch, TextBranch>;
}> = {
  comet: { name: 'Comet Thread', damage: 12, interval: 33, cadence: true, projectile: true,
    description: 'Aim a reliable bolt at a nearby enemy.',
    branches: { a: ['Piercing Thread', 'Pierce two additional enemies.', 'Split sideways after the second hit.'],
      b: ['Guided Thread', 'Prefer ranged enemies and elites.', 'Mark targets for a stronger hit from a different weapon.'] } },
  orbit: { name: 'Lantern Orbit', damage: 9, interval: 27, cadence: false, area: true,
    description: 'An orbiting lantern damages enemies it touches.',
    branches: { a: ['Close Guard', 'Add a second lantern in a tighter orbit.', 'Release sparks and briefly extend protection when a dash ends.'],
      b: ['Wide Sweep', 'Orbit farther out and spin faster.', 'Leave an ember trail as the lantern moves.'] } },
  starfall: { name: 'Starfall Needle', damage: 18, interval: 120, cadence: true, area: true,
    description: 'Mark the ground beneath a nearby enemy before a delayed impact.',
    branches: { a: ['Deep Impact', 'Deal 45% more damage in the inner half of the blast.', 'Deal 35% more damage to exposed major enemies.'],
      b: ['Meteor Shower', 'Add a smaller second impact.', 'Both impacts leave brief damage zones.'] } },
  prism: { name: 'Prism Fan', damage: 10, interval: 57, cadence: true, projectile: true,
    description: 'Fire three angled shards. Side shards deal half damage.',
    branches: { a: ['Tight Beam', 'Narrow the spread for close-range burst.', 'Fire a weaker follow-up volley.'],
      b: ['Wall Glass', 'Shards bounce off a wall once.', 'Banked shards grow wider.'] } },
  frost: { name: 'Frost Chime', damage: 8, interval: 108, cadence: true, area: true,
    description: 'Pulse around you and Chill enemies for 1.6s.',
    branches: { a: ['Deep Freeze', 'Chill lasts 2.4s.', 'A second Chime hit roots already-chilled regular enemies briefly.'],
      b: ['Traveling Ring', 'An expanding ring reaches medium range.', 'The first target struck emits another pulse.'] } },
  moth: { name: 'Moth Familiar', damage: 12, interval: 51, cadence: true,
    description: 'A companion strikes nearby enemies, preferring enemy casters.',
    branches: { a: ['Watchlight', 'Reach farther and prioritize support enemies.', 'Mark targets for another weapon to trigger a bonus hit.'],
      b: ['Twin Wings', 'Add a weaker moth that seeks a second target.', 'Both moths converge on recovering major enemies.'] } },
  mine: { name: 'Ink Mine', damage: 22, interval: 144, cadence: true, area: true, lingering: true,
    description: 'Drop a mine that arms after 0.6s and lasts up to 7s.',
    branches: { a: ['Sticky Ink', 'Leave a slowing pool.', 'Pull nearby regular enemies toward the blast.'],
      b: ['Cluster Ink', 'Drop two delayed follow-up charges.', 'Spread the charges across the route you just crossed.'] } },
  fork: { name: 'Tuning Fork', damage: 15, interval: 87, cadence: true, area: true,
    description: 'Send a short knockback cone in your movement direction.',
    branches: { a: ['Long Note', 'Increase reach and knockback.', 'Pushed enemies take 25% more from the next impact attack.'],
      b: ['Backbeat', 'Add a weaker pulse behind you.', 'Dash exits also release both pulses on a 2-second cooldown.'] } },
  ward: { name: 'Moonveil Ward', damage: 10, interval: 480, cadence: false, area: true,
    description: 'Absorb up to 9 damage from one hit. The ward reforms 8 seconds after it breaks.',
    reinforcement: '+3 damage absorption per charge.',
    branches: { a: ['Layered Paper', 'Absorb 5 more damage per charge.', 'The ward reforms after 6 seconds.'],
      b: ['Thorn Lining', 'A breaking ward damages enemies within 76 units.', 'The burst also marks enemies for +25% damage from the next impact by a different weapon.'] } },
  bell: { name: 'Mending Bell', damage: 0, interval: 720, cadence: false,
    description: 'Restore 5 HP every 12 seconds while wounded. In Duo, heal the lowest-health ally within 130 units, including yourself.',
    reinforcement: '+2 HP restored per ring.',
    branches: { a: ['Restorative Peal', 'Restore 3 more HP per ring.', 'Restore 2 more HP and ring again for half the listed heal on your other nearby teammate.'],
      b: ['Brisk Refrain', 'Ring every 9 seconds.', 'Ring every 7 seconds.'] } },
  snare: { name: 'Silk Tether', damage: 13, interval: 156, cadence: true, area: true,
    description: 'Cast a net under the nearest enemy within 215 units. It hits a 52-unit radius and slows regular enemies for 1 second.',
    branches: { a: ['Lockstitch', 'Also pin regular enemies for 0.55 seconds.', 'Mark enemies for +25% damage from the next impact by a different weapon.'],
      b: ['Wide Weave', 'Catch enemies in an 80-unit radius.', 'Slow regular enemies for 2 seconds.'] } },
};

export const GENERALS: Record<GeneralId, { name: string; cap: number; description: string; amount: number }> = {
  wick: { name: 'Quick Wick', cap: 4, amount: .15, description: '+15% attack rate' },
  guides: { name: 'Polished Guides', cap: 3, amount: .2, description: '+20% projectile speed' },
  split: { name: 'Split Prism', cap: 2, amount: 1, description: '+1 spread projectile at 35% damage' },
  filament: { name: 'Bright Filament', cap: 3, amount: .14, description: '+14% weapon damage' },
  aperture: { name: 'Wide Aperture', cap: 3, amount: .12, description: '+12% area radius' },
  fuse: { name: 'Long Fuse', cap: 3, amount: .2, description: '+20% lingering zone duration' },
  feet: { name: 'Fleet Feet', cap: 3, amount: .07, description: '+7% movement speed' },
  paws: { name: 'Soft Paws', cap: 3, amount: .15, description: '+15% dash recharge rate' },
  heart: { name: 'Sturdy Heart', cap: 3, amount: 10, description: '+10 max HP and heal 10 HP' },
  magnet: { name: 'Stardust Magnet', cap: 3, amount: 20, description: '+20 pickup radius' },
};

export const PACTS: Record<PactId, { name: string; upside: string; downside: string }> = {
  compass: { name: 'Shattered Compass', upside: '+1 spread projectile and +2 pierce', downside: '−20% projectile damage' },
  orrery: { name: 'Orrery Without Brakes', upside: '+35% weapon attack rate', downside: '+30% dash cooldown' },
  pressure: { name: 'Pressure Seal', upside: '+35% impact and zone radius', downside: '−18% movement speed' },
  winter: { name: 'Winter Tithe', upside: '+35% impact and zone damage against Chilled enemies', downside: 'Hearts heal half as much' },
  close: { name: 'Close Quarters', upside: '+30% damage against targets within 100 units of you', downside: '+25% incoming contact damage' },
  whistle: { name: 'Keeper’s Whistle', upside: '+45% Moth Familiar damage', downside: '−20% damage from other weapons' },
  afterimage: { name: 'Afterimage Lens', upside: 'Release a 22-damage burst at the end of each dash', downside: '−15 max HP' },
  night: { name: 'Long Night', upside: '+50% lingering zone duration', downside: '−30% pickup radius' },
};

export function newLoadout(): Loadout {
  return { weapons: [{ id: 'comet', rank: 1 }], general: {}, pacts: [] };
}

export function isCardId(value: unknown): value is CardId {
  if (typeof value !== 'string') return false;
  if (value === 'supplies' || value === 'keep') return true;
  const [key, suffix, extra] = value.split(':');
  if (extra !== undefined) return false;
  if (key === 'pact' || key === 'replace') return (PACT_IDS as readonly string[]).includes(suffix);
  const weapon = (WEAPON_IDS as readonly string[]).includes(key);
  if (suffix !== undefined) return weapon && (suffix === 'a' || suffix === 'b');
  return weapon || (GENERAL_IDS as readonly string[]).includes(key);
}

export function generalAmount(loadout: Loadout, id: GeneralId): number {
  return (loadout.general[id] ?? 0) * GENERALS[id].amount;
}

export function hasPact(loadout: Loadout, id: PactId): boolean {
  return loadout.pacts.includes(id);
}

export function attackInterval(loadout: Loadout, id: WeaponId): number {
  const base = WEAPONS[id].interval;
  if (!WEAPONS[id].cadence) return base;
  const bonus = generalAmount(loadout, 'wick') + (hasPact(loadout, 'orrery') ? .35 : 0);
  return Math.max(Math.ceil(base * .4), Math.round(base / (1 + bonus)));
}

export function projectileBonus(loadout: Loadout): number {
  return Math.min(3, generalAmount(loadout, 'split') + Number(hasPact(loadout, 'compass')));
}

export function hasLingering(weapon: WeaponProgress): boolean {
  return (weapon.id === 'mine' && weapon.branch === 'a')
    || (weapon.id === 'orbit' && weapon.branch === 'b' && weapon.rank === 5)
    || (weapon.id === 'starfall' && weapon.branch === 'b' && weapon.rank === 5);
}
