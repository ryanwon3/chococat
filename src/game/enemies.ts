import { ARENA_HEIGHT, ARENA_WIDTH, BATCH_INTERVAL, ENEMY_CAP, TICKS_PER_SECOND, scaledHp, waveNumber } from './config';
import { clamp, emitProjectile, unit } from './combat';
import { nextRandom } from './rng';
import type { Enemy, RegularKind, RunState } from './types';

const ENEMIES = {
  mite: { hp: 20, contact: 8, xp: 2, radius: 8 },
  beetle: { hp: 34, contact: 12, xp: 3, radius: 14 },
  moth: { hp: 24, contact: 8, xp: 3, radius: 11 },
} satisfies Record<RegularKind, object>;

function spawnEnemy(run: RunState, kind: RegularKind) {
  const edge = nextRandom(run.waveRng);
  const offset = nextRandom(edge.state);
  run.waveRng = offset.state;
  const side = Math.floor(edge.value * 4);
  const { hp: baseHp, radius, contact, xp } = ENEMIES[kind];
  const alongX = radius + offset.value * (ARENA_WIDTH - 2 * radius);
  const alongY = radius + offset.value * (ARENA_HEIGHT - 2 * radius);
  const x = side === 0 ? radius : side === 1 ? ARENA_WIDTH - radius : alongX;
  const y = side === 2 ? radius : side === 3 ? ARENA_HEIGHT - radius : alongY;
  const hp = scaledHp(baseHp, run.tick);
  if (run.enemies.length >= ENEMY_CAP) run.enemies.shift();
  run.enemies.push({
    id: run.nextEnemyId++, kind, x, y, hp, maxHp: hp, radius, contact, xp,
    nextAction: kind === 'moth' ? run.tick + 123 : run.tick,
    chargeLeft: 0, attack: null, orbitHitAt: [-Infinity, -Infinity],
  });
}

export function spawnScheduledBatch(run: RunState) {
  if (!run.tick || run.tick % BATCH_INTERVAL !== 0) return;
  spawnEnemy(run, 'mite');
  spawnEnemy(run, 'mite');
  const wave = waveNumber(run.tick);
  if (wave >= 2) {
    spawnEnemy(run, 'mite');
    spawnEnemy(run, 'beetle');
  }
  if (wave >= 3) spawnEnemy(run, 'moth');
}

function walk(enemy: Enemy, dx: number, dy: number, speed: number) {
  enemy.x = clamp(enemy.x + dx * speed / TICKS_PER_SECOND, enemy.radius, ARENA_WIDTH - enemy.radius);
  enemy.y = clamp(enemy.y + dy * speed / TICKS_PER_SECOND, enemy.radius, ARENA_HEIGHT - enemy.radius);
}

function beetleTurn(run: RunState, enemy: Enemy, distance: number, dx: number, dy: number) {
  const { tick } = run;
  if (enemy.attack?.kind === 'beetleWindup' && tick >= enemy.attack.until) {
    enemy.attack.kind = 'beetleCharge';
    enemy.chargeLeft = 260;
  }
  if (enemy.attack?.kind === 'beetleCharge') {
    const travel = Math.min(enemy.chargeLeft, 360 / TICKS_PER_SECOND);
    const { x, y } = enemy;
    walk(enemy, enemy.attack.dx, enemy.attack.dy, travel * TICKS_PER_SECOND);
    const moved = Math.hypot(enemy.x - x, enemy.y - y);
    enemy.chargeLeft -= travel;
    if (enemy.chargeLeft <= 0 || moved < travel - 0.001) {
      enemy.attack = null;
      enemy.nextAction = tick + 45;
    }
    return;
  }
  if (enemy.attack || tick < enemy.nextAction) return;
  if (distance <= 210) {
    enemy.attack = { kind: 'beetleWindup', until: tick + 39, dx: distance ? dx : 0, dy: distance ? dy : 1 };
  } else {
    walk(enemy, dx, dy, 65);
  }
}

function mothTurn(run: RunState, enemy: Enemy, distance: number, dx: number, dy: number) {
  if (!enemy.attack && run.tick >= enemy.nextAction) {
    enemy.attack = { kind: 'mothWindup', until: run.tick + 21, dx, dy: distance ? dy : 1 };
  }
  if (enemy.attack) {
    if (run.tick < enemy.attack.until) return;
    const aim = Math.atan2(enemy.attack.dy, enemy.attack.dx);
    for (const offset of [-Math.PI / 10, 0, Math.PI / 10]) {
      const angle = aim + offset;
      emitProjectile(run, false, enemy.x, enemy.y, 175 * Math.cos(angle), 175 * Math.sin(angle), 5, 9);
    }
    enemy.attack = null;
    enemy.nextAction = run.tick + 123;
    return;
  }
  const radial = distance > 260 ? 1 : distance < 200 ? -1 : 0;
  const direction = unit(radial * dx - 0.65 * dy, radial * dy + 0.65 * dx);
  walk(enemy, direction.x, direction.y, 75);
}

export function updateEnemies(run: RunState) {
  for (const enemy of run.enemies) {
    const dx = run.player.x - enemy.x;
    const dy = run.player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    const aim = unit(dx, dy);
    if (enemy.kind === 'mite') walk(enemy, aim.x, aim.y, 85);
    if (enemy.kind === 'beetle') beetleTurn(run, enemy, distance, aim.x, aim.y);
    if (enemy.kind === 'moth') mothTurn(run, enemy, distance, aim.x, aim.y);
  }
}
