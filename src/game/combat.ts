import {
  ARENA_HEIGHT, COMET_RANGE, COMET_SPEED, DASH_MULTIPLIER, DASH_TICKS,
  HIT_IMMUNITY, HOSTILE_CAP, ORBIT_HIT_INTERVAL, ORBIT_PERIOD, ORBIT_RADIUS,
  FRIENDLY_CAP, PLAYER_RADIUS, PLAYER_SPEED, TAU, TICKS_PER_SECOND,
} from './config';
import { arenaWidth } from './arena';
import type { Player, Point, Projectile, RunInput, RunState, Target } from './types';
import { combatStats } from './upgrades';
import { generalAmount, hasPact } from './arsenal';
import { consumeWard, creditWeaponKill, hitsWithProjectile, splitComet } from './expanded-weapons';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distanceSquared(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function overlaps(a: Point, b: Point, distance: number): boolean {
  return distanceSquared(a, b) <= distance ** 2;
}

export function unit(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  return length > 0 ? { x: x / length, y: y / length } : { x: 0, y: 0 };
}

export function movePlayer(run: RunState, input: RunInput) {
  const { player, tick } = run;
  const movement = unit(input.moveX, input.moveY);
  if (movement.x || movement.y) player.facing = movement;
  if (input.dashPressed && tick >= player.dashReadyAt) {
    player.dashDirection = player.facing;
    player.dashUntil = tick + DASH_TICKS;
    player.dashReadyAt = tick + combatStats(run).dashCooldown;
  }
  const dashing = tick < player.dashUntil;
  const direction = dashing ? player.dashDirection : movement;
  const loadout = run.expansion?.loadout;
  const walk = loadout ? (1 + generalAmount(loadout, 'feet')) * (hasPact(loadout, 'pressure') ? .82 : 1) : 1;
  const webbed = !dashing && (run.expansion?.areas.some(area => area.kind === 'web' && tick >= area.start
    && tick < area.end && overlaps(area, player, area.radius + PLAYER_RADIUS)) ?? false);
  const speed = PLAYER_SPEED * walk / TICKS_PER_SECOND * (dashing ? DASH_MULTIPLIER : webbed ? .7 : 1);
  const previous = { x: player.x, y: player.y };
  const x = player.x + direction.x * speed;
  const y = player.y + direction.y * speed;
  player.x = clamp(x, PLAYER_RADIUS, arenaWidth(run) - PLAYER_RADIUS);
  player.y = clamp(y, PLAYER_RADIUS, ARENA_HEIGHT - PLAYER_RADIUS);
  if (run.expansion) player.movement = { x: (player.x - previous.x) * TICKS_PER_SECOND, y: (player.y - previous.y) * TICKS_PER_SECOND };
  if (dashing && (player.x !== x || player.y !== y)) player.dashUntil = tick + 1;
}

export function hurtPlayer(run: RunState, damage: number, player = run.player): boolean {
  const { tick } = run;
  if (player.hp <= 0 || tick < player.dashUntil || tick < player.immuneUntil) return false;
  const defender = player === run.player ? run : run.partner;
  const remaining = defender ? consumeWard(defender, damage) : damage;
  player.hp = Math.max(0, player.hp - remaining);
  player.immuneUntil = tick + HIT_IMMUNITY;
  return true;
}

export function emitProjectile(
  run: RunState, friendly: boolean, x: number, y: number,
  vx: number, vy: number, radius: number, damage: number, hitsLeft = 1,
) {
  if (!friendly) {
    if (run.hostileCount >= HOSTILE_CAP) {
      run.projectiles.splice(run.projectiles.findIndex(shot => !shot.friendly), 1);
    } else {
      run.hostileCount++;
    }
  }
  if (friendly && run.expansion && run.projectiles.length - run.hostileCount >= FRIENDLY_CAP) return;
  const projectile = {
    friendly, x, y, vx, vy, radius, damage, hitsLeft, hitIds: [],
    ...(friendly && run.actor ? { actor: run.actor } : {}),
    expiresAt: run.tick + (friendly ? 58 : 480),
  } satisfies Projectile;
  run.projectiles.push(projectile);
  return projectile as Projectile;
}

export function targets(run: RunState): Target[] {
  const parts = run.expansion?.encounter?.parts;
  if (run.keeper) return [...run.enemies, run.keeper];
  return parts?.length ? [...run.enemies, ...parts] : run.enemies;
}

export function fireComet(run: RunState) {
  const { player, tick } = run;
  if (tick < player.cometReadyAt) return;
  let nearest: Target | undefined;
  let best = COMET_RANGE ** 2;
  for (const enemy of targets(run)) {
    if (enemy.hp <= 0) continue;
    const distance = distanceSquared(player, enemy);
    if (distance > COMET_RANGE ** 2) continue;
    // Mirrored movement can round equal world-space distances a few ulps apart.
    const tie = Math.abs(distance - best) <= 1e-8;
    if (!nearest || (!tie && distance < best) || (tie && enemy.id < nearest.id)) {
      nearest = enemy;
      best = distance;
    }
  }
  if (!nearest) return;
  const { cometDamage, cometHits, cometInterval } = combatStats(run);
  const aim = best ? unit(nearest.x - player.x, nearest.y - player.y) : player.facing;
  const muzzle = Math.min(15, Math.sqrt(best));
  emitProjectile(run, true, player.x + aim.x * muzzle, player.y + aim.y * muzzle,
    aim.x * COMET_SPEED, aim.y * COMET_SPEED, 3, cometDamage, cometHits);
  player.cometReadyAt = tick + cometInterval;
}

function hurtEnemy(run: RunState, enemy: Target, damage: number) {
  const lost = Math.min(damage, enemy.hp);
  enemy.hp -= lost;
  run.stats.damageDealt += lost;
}

export function orbitPosition(run: Pick<RunState, 'player' | 'tick'>, index: number): Point {
  const angle = TAU * (run.tick % ORBIT_PERIOD) / ORBIT_PERIOD + index * Math.PI;
  return {
    x: run.player.x + ORBIT_RADIUS * Math.cos(angle),
    y: run.player.y + ORBIT_RADIUS * Math.sin(angle),
  };
}

export function updateOrbit(run: RunState) {
  const { orbitCount, orbitDamage } = combatStats(run);
  for (let index = 0; index < orbitCount; index++) {
    const lantern = orbitPosition(run, index);
    for (const enemy of targets(run)) {
      if (enemy.hp > 0 && run.tick >= enemy.orbitHitAt[index] + ORBIT_HIT_INTERVAL
        && overlaps(lantern, enemy, enemy.radius + 10)) {
        hurtEnemy(run, enemy, orbitDamage);
        enemy.orbitHitAt[index] = run.tick;
      }
    }
  }
}

export function updateProjectiles(run: RunState, friendly: boolean) {
  const activeTargets = friendly ? targets(run) : [];
  const width = arenaWidth(run);
  const old = run.projectiles;
  const count = old.length;
  const active = old.slice(0, count).filter(shot => {
    if (shot.friendly !== friendly) return true;
    const from = { x: shot.x, y: shot.y };
    shot.x += shot.vx / TICKS_PER_SECOND;
    shot.y += shot.vy / TICKS_PER_SECOND;
    if (shot.bounces && (shot.x < 0 || shot.x > width || shot.y < 0 || shot.y > ARENA_HEIGHT)) {
      if (shot.x < 0 || shot.x > width) shot.vx *= -1;
      if (shot.y < 0 || shot.y > ARENA_HEIGHT) shot.vy *= -1;
      shot.x = clamp(shot.x, 0, width);
      shot.y = clamp(shot.y, 0, ARENA_HEIGHT);
      shot.bounces--;
      if (shot.bankGrows) shot.radius *= 1.65;
    }
    let alive = run.tick < shot.expiresAt
      && shot.x >= -shot.radius && shot.x <= width + shot.radius
      && shot.y >= -shot.radius && shot.y <= ARENA_HEIGHT + shot.radius;
    if (alive && friendly) {
      const actor = shot.actor && run.partner ? run.partner : run;
      for (const enemy of activeTargets) {
        if (enemy.hp <= 0 || shot.hitIds.includes(enemy.id)
          || !overlaps(shot, enemy, enemy.radius + shot.radius)) continue;
        if (!hitsWithProjectile(actor, shot, enemy, from)) continue;
        shot.hitIds.push(enemy.id);
        if (shot.canSplit && shot.hitIds.length === 2) {
          shot.canSplit = false;
          splitComet(actor, shot, enemy);
        }
        if (--shot.hitsLeft === 0) return false;
      }
    }
    if (alive && !friendly) {
      alive = !hitPlayers(run, player => overlaps(shot, player, PLAYER_RADIUS + shot.radius), shot.damage, true);
    }
    if (!alive && !friendly) run.hostileCount--;
    return alive;
  });
  run.projectiles = active.concat(old.slice(count));
  if (friendly && run.expansion) {
    for (const actor of run.partner ? [run, run.partner] : [run]) {
      const activeCasts = new Set(run.projectiles.filter(shot => shot.bonus && shot.actor === actor.actor).map(shot => shot.cast));
      const hits = actor.expansion!.bonusHits;
      for (const cast of hits.keys()) if (!activeCasts.has(cast)) hits.delete(cast);
    }
  }
}

export function hitPlayers(run: RunState, inRange: (player: Player) => boolean, damage: number, one = false) {
  const hit = inRange(run.player) && hurtPlayer(run, damage);
  const partner = run.partner;
  const next = (!one || !hit) && partner && inRange(partner.player) && hurtPlayer(partner, damage);
  return hit || Boolean(next);
}

export function resolveContact(run: RunState) {
  const multiplier = run.expansion && hasPact(run.expansion.loadout, 'close') ? 1.25 : 1;
  for (const enemy of run.enemies) {
    if (enemy.hp > 0 && overlaps(enemy, run.player, PLAYER_RADIUS + enemy.radius)) {
      hurtPlayer(run, Math.ceil(enemy.contact * multiplier));
    }
  }
}

export function resolveDeaths(run: RunState) {
  run.enemies = run.enemies.filter(enemy => {
    if (enemy.hp > 0) return true;
    if (enemy.kind === 'droplet') return false;
    const actor = enemy.lastActor && run.partner ? run.partner : run;
    creditWeaponKill(run, enemy);
    actor.stats.regularKills++;
    if (run.mode === 'duel') return false;
    if (run.expansion && run.pickups.length >= 240) {
      const found = run.pickups.find(pickup => pickup.kind === 'xp');
      if (found) found.value += enemy.xp;
    } else {
      run.pickups.push({ kind: 'xp', x: enemy.x, y: enemy.y, value: enemy.xp, expiresAt: Infinity });
    }
    if ((run.stats.regularKills + (run.partner?.stats.regularKills ?? 0)) % 12 === 0) {
      run.pickups.push({ kind: 'heart', x: enemy.x, y: enemy.y, value: 20, expiresAt: run.tick + 1200 });
    }
    return false;
  });
  if (run.keeper && run.keeper.hp <= 0) {
    creditWeaponKill(run, run.keeper);
    run.stats.bossKills++;
    run.keeper = null;
  }
}
