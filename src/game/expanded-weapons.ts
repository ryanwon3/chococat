import { ARENA_HEIGHT, COMET_RANGE, COMET_SPEED, ORBIT_PERIOD, TAU } from './config';
import { clamp, emitProjectile, overlaps, targets, unit } from './combat';
import {
  WEAPONS, attackInterval, generalAmount, hasPact, projectileBonus, type Loadout, type WeaponId, type WeaponProgress,
} from './arsenal';
import type { AreaEffect, AreaKind, Flash } from './expansion';
import { arenaWidth } from './arena';
import type { Enemy, Player, Point, Projectile, RunState, Target } from './types';

function bossPart(run: RunState, target: Target) {
  return run.expansion?.encounter?.parts.find(part => part.id === target.id);
}

function isExposed(run: RunState, target: Target) {
  const part = bossPart(run, target);
  return Boolean(part && part.exposedUntil > run.tick);
}

export function damageTarget(run: RunState, target: Target, amount: number, source?: WeaponId) {
  const lost = Math.min(amount, Math.max(0, target.hp));
  target.hp -= lost;
  run.stats.damageDealt += lost;
  if (lost) target.lastActor = run.actor;
  if (source && run.expansion && lost) {
    const stats = run.expansion.damageByWeapon[source] ??= { damage: 0, kills: 0 };
    stats.damage += lost;
    target.lastWeapon = source;
  }
}

export function creditWeaponKill(run: RunState, target: Target) {
  const actor = target.lastActor && run.partner ? run.partner : run;
  const stats = target.lastWeapon && actor.expansion?.damageByWeapon[target.lastWeapon];
  if (stats) stats.kills++;
}

type HitStyle = 'projectile' | 'impact' | 'zone' | 'direct';

export function weaponHit(run: RunState, target: Target, source: WeaponId, damage: number,
  style: HitStyle, from: Point, secondary = false, mark = false): boolean {
  if (target.hp <= 0) return false;
  const { loadout } = run.expansion!;
  const enemy = 'kind' in target ? target as Enemy : undefined;
  if (enemy?.kind === 'guard' && style === 'projectile' && (enemy.exposedUntil ?? 0) <= run.tick && enemy.front) {
    const incoming = unit(from.x - target.x, from.y - target.y);
    if (enemy.front.x * incoming.x + enemy.front.y * incoming.y > .62) return false;
  }
  if (enemy?.warded) damage *= .7;
  if (hasPact(loadout, 'compass') && style === 'projectile') damage *= .8;
  if (hasPact(loadout, 'whistle')) damage *= source === 'moth' ? 1.45 : .8;
  if (hasPact(loadout, 'close') && overlaps(run.player, target, 100)) damage *= 1.3;
  if (hasPact(loadout, 'winter') && (style === 'impact' || style === 'zone') && (target.chilledUntil ?? 0) > run.tick) damage *= 1.35;
  if (isExposed(run, target) && run.expansion!.encounter?.kind === 'telescope') damage *= 2;
  const activeMark = target.mark;
  if (!secondary && activeMark && activeMark.source !== source && activeMark.until > run.tick
    && (!activeMark.impactOnly || style === 'impact')) {
    target.mark = undefined;
    damage *= 1.25;
  }
  damageTarget(run, target, Math.max(1, Math.round(damage)), source);
  if (!secondary && mark && target.hp > 0) target.mark = { source, until: run.tick + 150, impactOnly: source === 'fork' || source === 'ward' || source === 'snare' };
  return true;
}

export function hitsWithProjectile(run: RunState, shot: Projectile, target: Target, from: Point): boolean {
  if (!shot.source) {
    damageTarget(run, target, shot.damage);
    return true;
  }
  const flags = run.expansion!;
  let bonusHits: Set<number> | undefined;
  if (shot.bonus && shot.cast !== undefined) {
    bonusHits = flags.bonusHits.get(shot.cast);
    if (bonusHits?.has(target.id)) return false;
  }
  // Blocking a shot consumes a hit without transferring damage or effects.
  const landed = weaponHit(run, target, shot.source, shot.damage, 'projectile', from, shot.secondary, shot.mark);
  if (!landed) shot.hitsLeft = 1;
  if (landed && shot.bonus && shot.cast !== undefined) {
    if (!bonusHits) flags.bonusHits.set(shot.cast, bonusHits = new Set());
    bonusHits.add(target.id);
  }
  return true;
}

function damageFor(loadout: Loadout, weapon: WeaponProgress) {
  const ranks = Number(weapon.rank >= 2) + Number(weapon.rank >= 4);
  return WEAPONS[weapon.id].damage * (1 + ranks * .2) * (1 + generalAmount(loadout, 'filament'));
}

export function expandedOrbitPosition(player: Point, tick: number, branch: WeaponProgress['branch'], index: number): Point {
  const period = branch === 'b' ? 82 : ORBIT_PERIOD;
  const radius = branch === 'b' ? 82 : branch === 'a' ? 45 : 56;
  const angle = TAU * (tick % period) / period + index * Math.PI;
  return { x: player.x + radius * Math.cos(angle), y: player.y + radius * Math.sin(angle) };
}

function selectTargets(run: RunState, spot: Point, range: number, priority?: (target: Target) => number) {
  return targets(run).filter(enemy => enemy.hp > 0 && overlaps(spot, enemy, range)).sort((a, b) =>
    (priority?.(a) ?? 0) - (priority?.(b) ?? 0)
    || (a.x - spot.x) ** 2 + (a.y - spot.y) ** 2 - ((b.x - spot.x) ** 2 + (b.y - spot.y) ** 2) || a.id - b.id);
}

function casterPriority(enemy: Target) {
  if (!('kind' in enemy)) return 1;
  return ['moth', 'owl', 'spider', 'warden', 'skater'].includes((enemy as Enemy).kind) ? 0 : 2;
}

function shot(run: RunState, source: 'comet' | 'prism', position: Point, angle: number, damage: number,
  cast: number, options: Partial<Projectile> = {}, hits = 1) {
  const speed = COMET_SPEED * (1 + generalAmount(run.expansion!.loadout, 'guides')) * (source === 'prism' ? .82 : 1);
  const radius = source === 'prism' ? 4 : 3;
  const projectile = emitProjectile(run, true, position.x, position.y, speed * Math.cos(angle), speed * Math.sin(angle),
    radius, damage, hits);
  if (projectile) Object.assign(projectile, { source, cast,
    expiresAt: run.tick + Math.ceil((source === 'comet' ? 490 : 345) * 60 / speed), ...options });
}

export function splitComet(run: RunState, projectile: Projectile, target: Target) {
  const angle = Math.atan2(projectile.vy, projectile.vx);
  for (const offset of [-.68, .68]) {
    shot(run, 'comet', projectile, angle + offset, projectile.damage * .42, projectile.cast!,
      { secondary: true, hitIds: [...projectile.hitIds, target.id] });
  }
}

function projectileVolley(run: RunState, weapon: WeaponProgress, damage: number, point: Point, angle: number, secondary = false) {
  const { loadout } = run.expansion!;
  const compass = hasPact(loadout, 'compass') ? 2 : 0;
  const cast = run.expansion!.nextEffect++;
  if (weapon.id === 'comet') {
    shot(run, 'comet', point, angle, damage, cast, {
      mark: weapon.rank === 5 && weapon.branch === 'b',
      canSplit: weapon.rank === 5 && weapon.branch === 'a',
    }, 1 + compass + (weapon.branch === 'a' ? 2 : 0));
  } else {
    const spread = weapon.branch === 'a' ? .17 : .35;
    for (const index of [-1, 0, 1]) {
      shot(run, 'prism', point, angle + spread * index, damage * (index ? .5 : 1), cast, {
        bounces: weapon.branch === 'b' ? 1 : 0, bankGrows: weapon.branch === 'b' && weapon.rank === 5, secondary,
      }, 1 + compass);
    }
  }
  if (!secondary) {
    for (let i = 0; i < projectileBonus(loadout); i++) {
      shot(run, weapon.id as 'comet' | 'prism', point, angle + [-.48, .48, .78][i], damage * .35, cast,
        { secondary: true, bonus: true }, 1 + compass);
    }
  }
}

function radiusFor(loadout: Loadout, radius: number, style: HitStyle = 'direct') {
  return radius * (1 + generalAmount(loadout, 'aperture'))
    * (hasPact(loadout, 'pressure') && (style === 'zone' || style === 'impact') ? 1.35 : 1);
}

function durationFor(loadout: Loadout, ticks: number) {
  return Math.round(ticks * (1 + generalAmount(loadout, 'fuse') + (hasPact(loadout, 'night') ? .5 : 0)));
}

export function addArea(run: RunState, kind: AreaKind, center: Point, radius: number, delay: number, duration: number,
  damage: number, weapon?: WeaponId, extras: Partial<AreaEffect> = {}) {
  const expansion = run.expansion!;
  if (expansion.areas.length >= 96) return;
  const start = run.tick + delay;
  expansion.areas.push({ id: expansion.nextEffect++, kind, x: center.x, y: center.y, radius, born: run.tick,
    start, end: start + duration, damage, weapon, nextHit: start, hits: [], ...extras });
}

function flash(run: RunState, kind: Flash['kind'], center: Point, radius: number, angle?: number) {
  if (run.expansion!.flashes.length < 40) run.expansion!.flashes.push({ x: center.x, y: center.y, radius, kind, angle, end: run.tick + 18 });
}

function chill(run: RunState, enemy: Target, duration: number, root: boolean) {
  if (root && 'kind' in enemy && (enemy.chilledUntil ?? 0) > run.tick) enemy.rootedUntil = run.tick + 32;
  enemy.chilledUntil = Math.max(enemy.chilledUntil ?? 0, run.tick + duration);
}

function frostPulse(run: RunState, center: Point, radius: number, damage: number, duration: number, root = false, secondary = false) {
  flash(run, 'frost', center, radius);
  for (const target of targets(run)) {
    if (!overlaps(center, target, radius + target.radius)) continue;
    if (weaponHit(run, target, 'frost', damage, 'direct', center, secondary)) chill(run, target, duration, root);
  }
}

function push(run: RunState, target: Target, from: Point, amount: number, inward = false) {
  if (!('kind' in target)) return;
  const aim = unit(target.x - from.x, target.y - from.y);
  target.x = clamp(target.x + aim.x * amount * (inward ? -1 : 1), target.radius, arenaWidth(run) - target.radius);
  target.y = clamp(target.y + aim.y * amount * (inward ? -1 : 1), target.radius, ARENA_HEIGHT - target.radius);
}

function inCone(from: Point, target: Point, direction: Point, twoSided = false) {
  const to = unit(target.x - from.x, target.y - from.y);
  const alignment = to.x * direction.x + to.y * direction.y;
  return (!to.x && !to.y) || (twoSided ? Math.abs(alignment) : alignment) >= .55;
}

function forkPulse(run: RunState, weapon: WeaponProgress, damage: number, aim: Point, secondary = false) {
  const { player } = run;
  const radius = radiusFor(run.expansion!.loadout, weapon.branch === 'a' ? 119 : 88);
  const cone = (direction: Point, amount: number, soft: boolean) => {
    flash(run, 'fork', player, radius, Math.atan2(direction.y, direction.x));
    for (const target of targets(run)) {
      if (!overlaps(player, target, radius + target.radius)) continue;
      if (!inCone(player, target, direction)) continue;
      if (weaponHit(run, target, 'fork', amount, 'direct', player, secondary || soft, weapon.rank === 5 && weapon.branch === 'a')) {
        push(run, target, player, weapon.branch === 'a' ? 42 : soft ? 16 : 26);
      }
    }
  };
  cone(aim, damage, false);
  if (weapon.branch === 'b') cone({ x: -aim.x, y: -aim.y }, damage * .55, true);
}

function orbitAttack(run: RunState, weapon: WeaponProgress, damage: number, dashEnded: boolean) {
  const expansion = run.expansion!;
  const { player, tick } = run;
  const radius = radiusFor(expansion.loadout, 14);
  const count = weapon.branch === 'a' ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const position = expandedOrbitPosition(player, tick, weapon.branch, i);
    for (const target of targets(run)) {
      const hits = run.actor ? (target.partnerOrbitHitAt ??= [-Infinity, -Infinity]) : target.orbitHitAt;
      if (tick < hits[i] + 27 || !overlaps(position, target, target.radius + radius)) continue;
      if (weaponHit(run, target, 'orbit', damage, 'direct', position)) hits[i] = tick;
    }
    if (weapon.rank === 5 && weapon.branch === 'b' && tick % 15 === 0) {
      addArea(run, 'ember', position, radiusFor(expansion.loadout, 19, 'zone'), 0, durationFor(expansion.loadout, 34), damage * .38, 'orbit');
    }
  }
  if (weapon.rank === 5 && weapon.branch === 'a' && dashEnded) {
    const burst = radiusFor(expansion.loadout, 85);
    player.immuneUntil = Math.max(player.immuneUntil, tick + 12);
    flash(run, 'dash', player, burst);
    for (const target of targets(run)) if (overlaps(player, target, target.radius + burst)) {
      weaponHit(run, target, 'orbit', damage * 1.4, 'direct', player, true);
    }
  }
}

function supportStats(run: RunState, id: 'ward' | 'bell') {
  return run.expansion!.damageByWeapon[id] ??= { damage: 0, kills: 0 };
}

export function consumeWard(run: RunState, damage: number): number {
  const { player, expansion, tick } = run;
  if (!expansion || !player.ward || damage <= 0) return damage;
  const ward = expansion.loadout.weapons.find(weapon => weapon.id === 'ward');
  if (!ward) return damage;
  const absorbed = Math.min(player.ward, damage);
  player.ward = 0;
  const stats = supportStats(run, 'ward');
  stats.absorbed = (stats.absorbed ?? 0) + absorbed;
  expansion.nextWeaponAt.ward = tick + (ward.branch === 'a' && ward.rank === 5 ? 360 : WEAPONS.ward.interval);
  flash(run, 'ward', player, 34);
  if (ward.branch === 'b') {
    addArea(run, 'impact', player, radiusFor(expansion.loadout, 76, 'impact'), 1, 14, damageFor(expansion.loadout, ward),
      'ward', { capstone: ward.rank === 5 });
  }
  return damage - absorbed;
}

function ringBell(run: RunState, weapon: WeaponProgress, ally?: Player): boolean {
  const { player } = run;
  const allies = [player];
  if (ally && ally.hp > 0 && overlaps(player, ally, 130)) allies.push(ally);
  const wounded = allies.filter(candidate => candidate.hp < candidate.maxHp)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  if (!wounded.length) return false;
  const strength = 5 + 2 * (Number(weapon.rank >= 2) + Number(weapon.rank >= 4))
    + (weapon.branch === 'a' ? weapon.rank === 5 ? 5 : 3 : 0);
  function heal(target: Player, amount: number) {
    const healed = Math.min(amount, target.maxHp - target.hp);
    target.hp += healed;
    const stats = supportStats(run, 'bell');
    stats.healed = (stats.healed ?? 0) + healed;
    flash(run, 'heal', target, 31);
  }
  heal(wounded[0], strength);
  if (wounded[1] && weapon.branch === 'a' && weapon.rank === 5) heal(wounded[1], Math.floor(strength / 2));
  return true;
}

function activate(run: RunState, weapon: WeaponProgress, damage: number, ally?: Player): boolean {
  const { loadout } = run.expansion!;
  const { player } = run;
  const { id, branch, rank } = weapon;
  switch (id) {
    case 'comet':
    case 'prism': {
      const focus = selectTargets(run, player, id === 'comet' ? COMET_RANGE : 345, branch === 'b' && id === 'comet' ? casterPriority : undefined)[0];
      if (!focus) return false;
      const aim = unit(focus.x - player.x, focus.y - player.y);
      const facing = aim.x || aim.y ? aim : player.facing;
      const angle = Math.atan2(facing.y, facing.x);
      const muzzle = Math.min(15, Math.hypot(focus.x - player.x, focus.y - player.y));
      projectileVolley(run, weapon, damage, { x: player.x + facing.x * muzzle, y: player.y + facing.y * muzzle }, angle);
      if (id === 'prism' && branch === 'a' && rank === 5) {
        addArea(run, 'charge', player, 0, 10, 1, damage * .55, id, { facing, branch });
      }
      return true;
    }
    case 'starfall': {
      const target = selectTargets(run, player, 360)[0];
      if (!target) return false;
      const radius = radiusFor(loadout, 48, 'impact');
      addArea(run, 'impact', target, radius, 24, 14, damage, id, { branch, capstone: rank === 5 });
      if (branch === 'b') {
        const path = unit(target.x - player.x, target.y - player.y);
        const center = { x: clamp(target.x - path.y * 53, 20, arenaWidth(run) - 20), y: clamp(target.y + path.x * 53, 20, ARENA_HEIGHT - 20) };
        addArea(run, 'impact', center, radius * .72, 34, 14, damage * .58, id, { branch, capstone: rank === 5 });
      }
      return true;
    }
    case 'frost': {
      const radius = radiusFor(loadout, branch === 'b' ? 145 : 82);
      if (!targets(run).some(target => target.hp > 0 && overlaps(player, target, radius + target.radius))) return false;
      if (branch === 'b') addArea(run, 'ring', player, radius, 0, 23, damage, id, { capstone: rank === 5 });
      else frostPulse(run, player, radius, damage, branch === 'a' ? 144 : 96, rank === 5 && branch === 'a');
      return true;
    }
    case 'moth': {
      const focus = selectTargets(run, player, branch === 'a' ? 420 : 310, enemy => {
        if (branch === 'b' && rank === 5 && isExposed(run, enemy)) return -1;
        return branch === 'a' && (enemy as Enemy).kind === 'warden' ? -1 : casterPriority(enemy);
      });
      if (!focus.length) return false;
      weaponHit(run, focus[0], id, damage, 'direct', player, false, rank === 5 && branch === 'a');
      flash(run, 'moth', focus[0], 21);
      if (branch === 'b') {
        const other = rank === 5 && isExposed(run, focus[0]) ? focus[0] : focus[1];
        if (other) { weaponHit(run, other, id, damage * .58, 'direct', player, true); flash(run, 'moth', other, 16); }
      }
      return true;
    }
    case 'mine': {
      const active = run.expansion!.areas.filter(area => area.kind === 'mine');
      if (active.length >= 3) return false;
      addArea(run, 'mine', player, radiusFor(loadout, 47, 'impact'), 36, 384, damage, id, {
        branch, capstone: rank === 5, facing: { ...player.facing },
      });
      return true;
    }
    case 'fork': {
      const radius = radiusFor(loadout, branch === 'a' ? 119 : 88);
      if (!targets(run).some(target => target.hp > 0 && overlaps(player, target, radius + target.radius)
        && inCone(player, target, player.facing, branch === 'b'))) return false;
      forkPulse(run, weapon, damage, player.facing);
      return true;
    }
    case 'ward':
      if (player.ward) return false;
      player.ward = 9 + 3 * (Number(rank >= 2) + Number(rank >= 4)) + (branch === 'a' ? 5 : 0);
      return true;
    case 'bell': return ringBell(run, weapon, ally);
    case 'snare': {
      const target = selectTargets(run, player, 215)[0];
      if (!target) return false;
      const radius = radiusFor(loadout, branch === 'b' ? 80 : 52, 'impact');
      addArea(run, 'impact', target, radius, 15, 15, damage, id, { branch, capstone: rank === 5 });
      return true;
    }
    case 'orbit': return false;
  }
}

function detonate(run: RunState, effect: AreaEffect) {
  if (effect.kind === 'charge' && effect.weapon === 'prism') {
    const aim = effect.facing!;
    projectileVolley(run, { id: 'prism', rank: 5, branch: 'a' }, effect.damage, run.player, Math.atan2(aim.y, aim.x), true);
    return;
  }
  const source = effect.weapon!;
  flash(run, source === 'snare' ? 'snare' : source === 'ward' ? 'ward' : 'blast', effect, effect.radius);
  for (const enemy of targets(run)) {
    if (!overlaps(effect, enemy, effect.radius + enemy.radius)) continue;
    let damage = effect.damage;
    if (source === 'starfall' && effect.branch === 'a') {
      if (overlaps(effect, enemy, effect.radius * .5)) damage *= 1.45;
      if (effect.capstone && isExposed(run, enemy)) damage *= 1.35;
    }
    const marked = effect.capstone && (source === 'ward' || (source === 'snare' && effect.branch === 'a'));
    if (!weaponHit(run, enemy, source, damage, 'impact', effect, effect.kind === 'charge', marked)) continue;
    if (effect.kind === 'mine' && effect.branch === 'a' && effect.capstone) push(run, enemy, effect, 28, true);
    if (source === 'snare' && 'kind' in enemy) {
      const extended = effect.branch === 'b' && effect.capstone;
      enemy.slowedUntil = Math.max(enemy.slowedUntil ?? 0, run.tick + (extended ? 120 : 60));
      if (effect.branch === 'a') enemy.rootedUntil = Math.max(enemy.rootedUntil ?? 0, run.tick + 33);
    }
  }
  const { loadout } = run.expansion!;
  if (effect.kind === 'mine' && effect.branch === 'a') {
    addArea(run, 'ink', effect, radiusFor(loadout, 59, 'zone'), 0, durationFor(loadout, 95), effect.damage * .20, 'mine');
  } else if (effect.kind === 'mine' && effect.branch === 'b') {
    const aim = effect.facing!;
    for (const index of [1, 2]) {
      const offset = effect.capstone ? -46 * index : 15 * (index === 1 ? -1 : 1);
      const center = { x: clamp(effect.x + aim.x * offset, 12, arenaWidth(run) - 12),
        y: clamp(effect.y + aim.y * offset, 12, ARENA_HEIGHT - 12) };
      addArea(run, 'charge', center, effect.radius * .74, index * 16, 12, effect.damage * .35, 'mine');
    }
  } else if (source === 'starfall' && effect.branch === 'b' && effect.capstone) {
    addArea(run, 'ember', effect, effect.radius * .82, 0, durationFor(loadout, 65), effect.damage * .18, 'starfall');
  }
}

function updateAreas(run: RunState) {
  const expansion = run.expansion!;
  for (const area of [...expansion.areas]) {
    if (run.tick < area.start || run.tick >= area.end) continue;
    if (area.kind === 'web') continue;
    if (area.kind === 'mine') {
      if (targets(run).some(enemy => enemy.hp > 0 && overlaps(area, enemy, 24 + enemy.radius))) {
        detonate(run, area);
        area.end = run.tick;
      }
    } else if (area.kind === 'impact' || area.kind === 'charge') {
      if (area.nextHit === area.start) { detonate(run, area); area.nextHit = Infinity; }
    } else if (area.kind === 'ring') {
      const radius = area.radius * (run.tick - area.start + 1) / (area.end - area.start);
      for (const target of targets(run)) {
        if (area.hits.includes(target.id) || !overlaps(area, target, radius + target.radius)) continue;
        if (!weaponHit(run, target, 'frost', area.damage, 'direct', area, area.hits.length > 0)) continue;
        area.hits.push(target.id);
        chill(run, target, 96, false);
        if (area.capstone && area.hits.length === 1) frostPulse(run, target, 62, area.damage * .52, 96, false, true);
      }
    } else if (run.tick >= area.nextHit) {
      area.nextHit = run.tick + 27;
      for (const target of targets(run)) if (overlaps(area, target, area.radius + target.radius)) {
        weaponHit(run, target, area.weapon!, area.damage, 'zone', area, true);
        if (area.kind === 'ink') target.slowedUntil = run.tick + 32;
      }
    }
  }
  expansion.areas = expansion.areas.filter(area => run.tick < area.end);
  expansion.flashes = expansion.flashes.filter(effect => run.tick < effect.end);
}

export function updateExpandedWeapons(run: RunState, ally = run.partner?.player) {
  const expansion = run.expansion!;
  const { player, tick } = run;
  const dashing = tick < player.dashUntil;
  const dashEnded = expansion.pastDash && !dashing;
  expansion.pastDash = dashing;
  updateAreas(run);
  if (player.hp <= 0) return;
  for (const weapon of expansion.loadout.weapons) {
    const damage = damageFor(expansion.loadout, weapon);
    const { id } = weapon;
    if (id === 'orbit') orbitAttack(run, weapon, damage, dashEnded);
    else {
      if (id === 'fork' && weapon.rank === 5 && weapon.branch === 'b' && dashEnded && tick >= expansion.dashForkReadyAt) {
        expansion.dashForkReadyAt = tick + 120;
        forkPulse(run, weapon, damage * .8, player.dashDirection, true);
      }
      if (tick >= (expansion.nextWeaponAt[id] ?? 0) && activate(run, weapon, damage, ally)) {
        const interval = id === 'bell' && weapon.branch === 'b' ? weapon.rank === 5 ? 420 : 540 : attackInterval(expansion.loadout, id);
        expansion.nextWeaponAt[id] = tick + interval;
      }
    }
  }
  if (dashEnded && hasPact(expansion.loadout, 'afterimage')) {
    const radius = radiusFor(expansion.loadout, 75);
    flash(run, 'dash', player, radius);
    for (const target of targets(run)) if (overlaps(player, target, radius + target.radius)) {
      damageTarget(run, target, Math.min(target.hp, 22));
    }
  }
}
