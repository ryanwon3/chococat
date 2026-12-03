import { ARENA_HEIGHT, BATCH_INTERVAL, ENEMY_CAP, TICKS_PER_SECOND, scaledHp, waveNumber } from './config';
import { clamp, emitProjectile, hurtPlayer, overlaps, unit } from './combat';
import { arenaWidth, liveClosest } from './arena';
import { addArea } from './expanded-weapons';
import { nextRandom } from './rng';
import type { Enemy, Point, RegularKind, RunState } from './types';

const ENEMIES = {
  mite: { hp: 20, contact: 8, xp: 2, radius: 8 },
  beetle: { hp: 34, contact: 12, xp: 3, radius: 14 },
  moth: { hp: 24, contact: 8, xp: 3, radius: 11 },
  spider: { hp: 35, contact: 10, xp: 5, radius: 13 },
  owl: { hp: 40, contact: 11, xp: 6, radius: 13 },
  guard: { hp: 51, contact: 12, xp: 6, radius: 15 },
  warden: { hp: 38, contact: 8, xp: 6, radius: 12 },
  bud: { hp: 28, contact: 8, xp: 5, radius: 12 },
  droplet: { hp: 8, contact: 5, xp: 0, radius: 6 },
  skater: { hp: 34, contact: 9, xp: 6, radius: 12 },
} satisfies Record<RegularKind, object>;

export function spawnEnemy(run: RunState, kind: RegularKind, position?: Point) {
  const { hp: baseHp, radius, contact, xp } = ENEMIES[kind];
  const width = arenaWidth(run);
  let { x, y } = position ?? { x: 0, y: 0 };
  if (!position) {
    const edge = nextRandom(run.waveRng);
    const offset = nextRandom(edge.state);
    run.waveRng = offset.state;
    const side = Math.floor(edge.value * 4);
    const alongX = radius + offset.value * (width - 2 * radius);
    const alongY = radius + offset.value * (ARENA_HEIGHT - 2 * radius);
    x = side === 0 ? radius : side === 1 ? width - radius : alongX;
    y = side === 2 ? radius : side === 3 ? ARENA_HEIGHT - radius : alongY;
  }
  const expandedXp = run.tick < 2400 ? 3 : run.tick < 6300 ? 2 : 1;
  const hp = kind === 'droplet' ? baseHp : scaledHp(baseHp, run.tick, run.mode === 'duo' ? 1.35 : 1);
  if (run.enemies.length >= ENEMY_CAP) run.enemies.shift();
  run.enemies.push({
    id: run.nextEnemyId++, kind,
    x: clamp(x, radius, width - radius), y: clamp(y, radius, ARENA_HEIGHT - radius),
    hp, maxHp: hp, radius, contact, xp: run.expansion && kind !== 'droplet' ? expandedXp : xp,
    nextAction: run.tick + (kind === 'moth' ? 123 : kind === 'droplet' ? 27 : 0),
    chargeLeft: 0, attack: null, orbitHitAt: [-Infinity, -Infinity],
  });
}

export function spawnScheduledBatch(run: RunState) {
  if (!run.tick || run.tick % BATCH_INTERVAL !== 0) return;
  if (run.expansion) {
    const elapsed = run.tick / 60;
    const encounter = run.expansion.encounter;
    if (encounter && (run.mode === 'duel' ? encounter.start === run.tick :
      run.tick - encounter.start < 240 || run.tick % (2 * BATCH_INTERVAL) !== 0)) return;
    const groups: [number, RegularKind[]][] = [
      [0, ['mite', 'mite']],
      [24, ['mite', 'mite', 'beetle']],
      [51, ['mite', 'beetle', 'moth']],
      [92, ['mite', 'moth', 'guard']],
      [125, ['mite', 'mite', 'spider', 'bud']],
      [160, ['mite', 'beetle', 'warden', 'bud']],
      [197, ['mite', 'owl', 'guard', 'warden']],
      [236, ['mite', 'spider', 'skater', 'bud']],
      [285, ['mite', 'mite', 'guard', 'warden', 'owl']],
      [328, ['mite', 'mite', 'beetle', 'spider', 'skater']],
      [384, ['mite', 'mite', 'bud', 'warden', 'owl', 'skater']],
      [425, ['mite', 'mite', 'guard', 'spider', 'owl', 'skater']],
    ];
    const group = groups.reduce((selected, [time, kinds]) => time <= elapsed ? kinds : selected, groups[0][1]);
    for (const kind of group) spawnEnemy(run, kind);
    if (run.mode === 'duo') spawnEnemy(run, 'mite');
    return;
  }
  spawnEnemy(run, 'mite');
  spawnEnemy(run, 'mite');
  const wave = waveNumber(run.tick);
  if (wave >= 2) {
    spawnEnemy(run, 'mite');
    spawnEnemy(run, 'beetle');
  }
  if (wave >= 3) spawnEnemy(run, 'moth');
}

function walk(run: RunState, enemy: Enemy, dx: number, dy: number, speed: number, ignoreSlow = false) {
  if (!ignoreSlow) {
    if ((enemy.rootedUntil ?? 0) > run.tick) return;
    if ((enemy.chilledUntil ?? 0) > run.tick || (enemy.slowedUntil ?? 0) > run.tick) speed *= .75;
  }
  enemy.x = clamp(enemy.x + dx * speed / TICKS_PER_SECOND, enemy.radius, arenaWidth(run) - enemy.radius);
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
    walk(run, enemy, enemy.attack.dx, enemy.attack.dy, travel * TICKS_PER_SECOND, true);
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
    walk(run, enemy, dx, dy, 65);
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
  walk(run, enemy, direction.x, direction.y, 75);
}

function keepDistance(run: RunState, enemy: Enemy, distance: number, aim: Point, radius: number, speed: number) {
  const radial = distance > radius + 30 ? 1 : distance < radius - 30 ? -.9 : 0;
  const direction = unit(radial * aim.x - .7 * aim.y, radial * aim.y + .7 * aim.x);
  walk(run, enemy, direction.x, direction.y, speed);
}

function updateSpecial(run: RunState, enemy: Enemy, distance: number, aim: Point) {
  const { tick } = run;
  const player = liveClosest(run, enemy);
  const attack = enemy.attack;
  const facing = distance ? aim : { x: 0, y: 1 };
  switch (enemy.kind) {
    case 'spider':
      if (attack && attack.target) {
        if (tick < attack.until) return;
        addArea(run, 'web', attack.target, 40, 0, 240, 0);
        enemy.attack = null;
        enemy.nextAction = tick + 210;
      } else if (tick >= enemy.nextAction && distance < 320) {
        enemy.attack = { kind: 'webWindup', until: tick + 30, dx: facing.x, dy: facing.y, target: { x: player.x, y: player.y } };
      } else keepDistance(run, enemy, distance, facing, 160, 68);
      return;
    case 'owl':
    case 'skater': {
      const owl = enemy.kind === 'owl';
      if (attack) {
        if (!owl && attack.kind === 'skaterDash') {
          if (tick < attack.until) { walk(run, enemy, attack.dx, attack.dy, 330, true); return; }
          const target = attack.target!;
          const bolt = unit(target.x - enemy.x, target.y - enemy.y);
          emitProjectile(run, false, enemy.x, enemy.y, bolt.x * 280, bolt.y * 280, 5, 11);
        } else if (tick < attack.until) return;
        else if (!owl) { attack.kind = 'skaterDash'; attack.until = tick + 19; return; }
        else emitProjectile(run, false, enemy.x, enemy.y, attack.dx * 340, attack.dy * 340, 5, 13);
        enemy.attack = null;
        enemy.nextAction = tick + (owl ? 150 : 140);
        return;
      }
      if (tick >= enemy.nextAction && distance < 405) {
        const moving = player.movement ?? { x: 0, y: 0 };
        const target = { x: player.x + (owl ? moving.x * .35 : 0), y: player.y + (owl ? moving.y * .35 : 0) };
        const lock = owl ? unit(target.x - enemy.x, target.y - enemy.y) : { x: -facing.y, y: facing.x };
        enemy.attack = { kind: owl ? 'owlWindup' : 'skaterWindup', dx: lock.x, dy: lock.y, target, until: tick + 30 };
      } else if (tick >= enemy.nextAction - 72) keepDistance(run, enemy, distance, facing, owl ? 255 : 215, 75);
      return;
    }
    case 'guard':
      if (attack) {
        if (tick < attack.until) return;
        if (overlaps(enemy, player, 58)) hurtPlayer(run, 15, player);
        enemy.attack = null;
        enemy.nextAction = tick + 120;
        enemy.exposedUntil = tick + 72;
      } else if ((enemy.exposedUntil ?? 0) <= tick) {
        if (!enemy.front || tick % 42 === 0) enemy.front = facing;
        if (distance < 57 && tick >= enemy.nextAction) {
          enemy.attack = { kind: 'guardWindup', dx: facing.x, dy: facing.y, until: tick + 36 };
          enemy.exposedUntil = tick + 108;
        } else if (distance > 48) walk(run, enemy, facing.x, facing.y, 62);
      }
      return;
    case 'warden':
      keepDistance(run, enemy, distance, facing, 195, 51);
      return;
    case 'droplet':
      if (tick < enemy.nextAction) return;
      walk(run, enemy, facing.x, facing.y, 113);
      return;
    default:
      walk(run, enemy, facing.x, facing.y, 77);
  }
}

export function updateWards(run: RunState) {
  for (const enemy of run.enemies) {
    enemy.warded = false;
    if (enemy.kind === 'warden') enemy.wardTargets = [];
  }
  for (const warden of run.enemies) {
    if (warden.kind !== 'warden' || warden.hp <= 0) continue;
    const linked = run.enemies.filter(enemy => enemy.kind !== 'warden'
      && enemy.hp > 0 && !enemy.warded && overlaps(warden, enemy, 155)).slice(0, 2);
    for (const enemy of linked) enemy.warded = true;
    warden.wardTargets = linked.map(enemy => enemy.id);
  }
}

export function updateEnemies(run: RunState) {
  for (const enemy of run.enemies) {
    const player = liveClosest(run, enemy);
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    const aim = unit(dx, dy);
    if (enemy.kind === 'mite') walk(run, enemy, aim.x, aim.y, 85);
    if (enemy.kind === 'beetle') beetleTurn(run, enemy, distance, aim.x, aim.y);
    if (enemy.kind === 'moth') mothTurn(run, enemy, distance, aim.x, aim.y);
    if (run.expansion && enemy.kind !== 'mite' && enemy.kind !== 'beetle' && enemy.kind !== 'moth') {
      updateSpecial(run, enemy, distance, aim);
    }
  }
}
