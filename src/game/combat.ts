import {
  ARENA_HEIGHT, ARENA_WIDTH, COMET_RANGE, COMET_SPEED, DASH_MULTIPLIER, DASH_TICKS,
  HIT_IMMUNITY, HOSTILE_CAP, ORBIT_HIT_INTERVAL, ORBIT_PERIOD, ORBIT_RADIUS,
  PLAYER_RADIUS, PLAYER_SPEED, TAU, TICKS_PER_SECOND,
} from './config';
import type { Point, RunInput, RunState, Target } from './types';
import { combatStats } from './upgrades';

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
  const speed = PLAYER_SPEED / TICKS_PER_SECOND * (dashing ? DASH_MULTIPLIER : 1);
  const x = player.x + direction.x * speed;
  const y = player.y + direction.y * speed;
  player.x = clamp(x, PLAYER_RADIUS, ARENA_WIDTH - PLAYER_RADIUS);
  player.y = clamp(y, PLAYER_RADIUS, ARENA_HEIGHT - PLAYER_RADIUS);
  if (dashing && (player.x !== x || player.y !== y)) player.dashUntil = tick + 1;
}

export function hurtPlayer(run: RunState, damage: number): boolean {
  const { player, tick } = run;
  if (player.hp <= 0 || tick < player.dashUntil || tick < player.immuneUntil) return false;
  player.hp = Math.max(0, player.hp - damage);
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
  run.projectiles.push({
    friendly, x, y, vx, vy, radius, damage, hitsLeft, hitIds: [],
    expiresAt: run.tick + (friendly ? 58 : 480),
  });
}

function targets(run: RunState): Target[] {
  return run.keeper ? [...run.enemies, run.keeper] : run.enemies;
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
  run.projectiles = run.projectiles.filter(shot => {
    if (shot.friendly !== friendly) return true;
    shot.x += shot.vx / TICKS_PER_SECOND;
    shot.y += shot.vy / TICKS_PER_SECOND;
    let alive = run.tick < shot.expiresAt
      && shot.x >= -shot.radius && shot.x <= ARENA_WIDTH + shot.radius
      && shot.y >= -shot.radius && shot.y <= ARENA_HEIGHT + shot.radius;
    if (alive && friendly) {
      for (const enemy of activeTargets) {
        if (enemy.hp <= 0 || shot.hitIds.includes(enemy.id)
          || !overlaps(shot, enemy, enemy.radius + shot.radius)) continue;
        hurtEnemy(run, enemy, shot.damage);
        shot.hitIds.push(enemy.id);
        if (--shot.hitsLeft === 0) return false;
      }
    }
    if (alive && !friendly && overlaps(shot, run.player, PLAYER_RADIUS + shot.radius)) {
      alive = !hurtPlayer(run, shot.damage);
    }
    if (!alive && !friendly) run.hostileCount--;
    return alive;
  });
}

export function resolveContact(run: RunState) {
  for (const enemy of run.enemies) {
    if (enemy.hp > 0 && overlaps(enemy, run.player, PLAYER_RADIUS + enemy.radius)) {
      hurtPlayer(run, enemy.contact);
    }
  }
}

export function resolveDeaths(run: RunState) {
  run.enemies = run.enemies.filter(enemy => {
    if (enemy.hp > 0) return true;
    run.stats.regularKills++;
    run.pickups.push({ kind: 'xp', x: enemy.x, y: enemy.y, value: enemy.xp, expiresAt: Infinity });
    if (run.stats.regularKills % 12 === 0) {
      run.pickups.push({ kind: 'heart', x: enemy.x, y: enemy.y, value: 20, expiresAt: run.tick + 1200 });
    }
    return false;
  });
  if (run.keeper && run.keeper.hp <= 0) {
    run.stats.bossKills++;
    run.keeper = null;
  }
}
