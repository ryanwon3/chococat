import { expect, test } from 'vitest';
import { createPrototypeRun as createRun } from '../../src/game/run';
import { spawnScheduledBatch, updateEnemies } from '../../src/game/enemies';
import { emitProjectile, resolveDeaths } from '../../src/game/combat';
import { mite } from './fixture';

test('first_three_batch_compositions_match_clock', () => {
  const run = createRun(10);
  const other = createRun(10);
  other.draftRng = 9;
  for (const [tick, expected] of [
    [180, ['mite', 'mite']],
    [1800, ['mite', 'mite', 'mite', 'beetle']],
    [3600, ['mite', 'mite', 'mite', 'beetle', 'moth']],
    [7380, ['mite', 'mite', 'mite', 'beetle', 'moth']],
  ] as const) {
    run.tick = other.tick = tick;
    run.enemies = [];
    other.enemies = [];
    spawnScheduledBatch(run);
    spawnScheduledBatch(other);
    expect(run.enemies.map(enemy => enemy.kind)).toEqual(expected);
    expect(run.enemies).toEqual(other.enemies);
  }
  expect(run.enemies.map(enemy => enemy.hp)).toEqual([24, 24, 24, 41, 29]);
});

test('beetle_commits_to_its_marked_lane', () => {
  const run = createRun(2);
  const beetle = Object.assign(mite(run, 400, 320), { kind: 'beetle' } as const);
  updateEnemies(run);
  expect(beetle.attack).toMatchObject({ kind: 'beetleWindup', dx: 1, dy: 0, until: 39 });
  run.player.y += 130;
  for (run.tick = 1; run.tick < 39; run.tick++) updateEnemies(run);
  expect(beetle.x).toBe(400);
  updateEnemies(run);
  expect(beetle.x).toBeGreaterThan(400);
  expect(beetle.y).toBe(320);
});

test('moth_fires_three_after_21_tick_windup', () => {
  const run = createRun(2);
  const moth = Object.assign(mite(run, 250, 320), { kind: 'moth' } as const);
  updateEnemies(run);
  expect(moth.attack).toMatchObject({ kind: 'mothWindup', until: 21 });
  for (run.tick = 1; run.tick < 21; run.tick++) updateEnemies(run);
  expect(run.projectiles).toHaveLength(0);
  updateEnemies(run);
  expect(run.projectiles.map(shot => shot.damage)).toEqual([9, 9, 9]);
});

test('twelfth_regular_kill_drops_one_heart', () => {
  const run = createRun(2);
  for (let i = 0; i < 11; i++) mite(run).hp = 0;
  resolveDeaths(run);
  expect(run.pickups.filter(pickup => pickup.kind === 'heart')).toHaveLength(0);
  mite(run).hp = 0;
  resolveDeaths(run);
  expect(run.pickups.filter(pickup => pickup.kind === 'heart')).toHaveLength(1);
  expect(run.pickups.filter(pickup => pickup.kind === 'xp')).toHaveLength(12);
});

test('entity caps evict the oldest entries without rewards', () => {
  const run = createRun(1);
  for (let i = 0; i < 120; i++) mite(run);
  run.tick = 180;
  spawnScheduledBatch(run);
  expect(run.enemies).toHaveLength(120);
  expect(run.enemies[0].id).toBe(3);
  for (let i = 0; i < 481; i++) emitProjectile(run, false, i, 0, 1, 0, 5, 9);
  expect(run.projectiles).toHaveLength(480);
  expect(run.projectiles[0].x).toBe(1);
  expect(run.stats.regularKills).toBe(0);
  expect(run.pickups).toHaveLength(0);
});
