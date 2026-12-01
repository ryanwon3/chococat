import { expect, test } from 'vitest';
import { createPrototypeRun as createRun, setPaused, stepRun } from '../../src/game/run';
import { hurtPlayer } from '../../src/game/combat';
import { idle, mite, ticks } from './fixture';

test('moves_at_180_and_clamps_to_bounds', () => {
  const run = createRun(1);
  ticks(run, 60, { ...idle, moveX: 1 });
  expect(run.player.x).toBe(660);
  const diagonal = createRun(1);
  ticks(diagonal, 60, { ...idle, moveX: 1, moveY: 1 });
  expect(Math.hypot(diagonal.player.x - 480, diagonal.player.y - 320)).toBeCloseTo(180);
  run.player.x = 947;
  run.player.y = 627;
  stepRun(run, { ...idle, moveX: 1, moveY: 1 });
  expect([run.player.x, run.player.y]).toEqual([948, 628]);
  run.player.x = 13;
  run.player.y = 13;
  stepRun(run, { ...idle, moveX: -1, moveY: -1 });
  expect([run.player.x, run.player.y]).toEqual([12, 12]);
});

test('dash_uses_facing_and_protects_for_11_ticks', () => {
  const run = createRun(1);
  stepRun(run, { ...idle, dashPressed: true });
  for (let elapsed = 0; elapsed < 11; elapsed++) {
    expect(hurtPlayer(run, 9)).toBe(false);
    if (elapsed < 10) stepRun(run, idle);
  }
  expect(run.player.y).toBeCloseTo(320 - 11 * 8.4);
  stepRun(run, idle);
  expect(hurtPlayer(run, 9)).toBe(true);
  ticks(run, 179);
  stepRun(run, { ...idle, dashPressed: true });
  expect(run.player.dashReadyAt).toBe(193);
  stepRun(run, { ...idle, dashPressed: true });
  expect(run.player.dashReadyAt).toBe(385);
});

test('contact_iframes_block_hits_before_36_ticks', () => {
  const run = createRun(1);
  expect(run.player.hp).toBe(100);
  hurtPlayer(run, 9);
  expect(run.player.hp).toBe(91);
  ticks(run, 35);
  hurtPlayer(run, 9);
  expect(run.player.hp).toBe(91);
  ticks(run, 1);
  hurtPlayer(run, 9);
  expect(run.player.hp).toBe(82);
});

test('comet_thread_breaks_distance_ties_by_spawn_order', () => {
  const run = createRun(1);
  const earlier = mite(run, 580, 320);
  const later = mite(run, 380, 320);
  run.enemies.reverse();
  ticks(run, 10);
  expect([earlier.hp, later.hp, run.stats.damageDealt]).toEqual([8, 20, 12]);
});

test('Comet Thread waits for an in-range target', () => {
  const run = createRun(1);
  mite(run, 13, 320);
  stepRun(run, idle);
  expect(run.projectiles).toHaveLength(0);
  mite(run, 480, 380);
  stepRun(run, idle);
  expect(run.projectiles).toHaveLength(1);
});

test('pause_freezes_world_and_timers', () => {
  const run = createRun(1);
  stepRun(run, { ...idle, dashPressed: true });
  setPaused(run, true);
  const frozen = structuredClone(run);
  ticks(run, 600, { ...idle, moveX: 1 });
  expect(run).toEqual(frozen);
  setPaused(run, false);
  stepRun(run, idle);
  expect(run.tick).toBe(2);
});

test('identical seeds and input yield identical state', () => {
  const a = createRun(37);
  const b = createRun(37);
  ticks(a, 240, { ...idle, moveX: 1 });
  ticks(b, 240, { ...idle, moveX: 1 });
  expect(a).toEqual(b);
});
